import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useListing } from "@/hooks/useListings";
import { signMediaDeep } from "@/lib/mediaUrl";
import { liveAuctionStage, mergeAuctionFeed } from "@/lib/liveAuction";

const tag = () => Math.random().toString(36).slice(2, 10);

export interface LiveAuctionPerson { id: string; username: string; avatar_url: string | null }
interface ChatRow { id: string; user_id: string; body: string | null; created_at: string }

/**
 * A real live auction room: the price, highest bidder and end time come from the
 * auction item itself, bids arrive live from the bids table, and chat is saved with the room.
 */
export const useLiveAuction = (roomId: string) => {
  const { user } = useAuth();
  const userId = user?.id;

  const roomQuery = useQuery({
    queryKey: ["live-auction-room", roomId],
    refetchInterval: 15_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("live_rooms")
        .select("id, host_id, title, status, listing_id, listings:listing_id(posts:post_id(image_url))")
        .eq("id", roomId)
        .eq("kind", "auction")
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) return null;
      const signed: any = await signMediaDeep(data as any);
      return {
        id: signed.id as string,
        host_id: signed.host_id as string,
        title: signed.title as string,
        status: signed.status as string,
        listing_id: signed.listing_id as string | null,
        image: (signed.listings?.posts?.image_url ?? null) as string | null,
      };
    },
  });
  const room = roomQuery.data ?? null;

  const { listing, bids, loading: listingLoading, refresh } = useListing(room?.listing_id ?? null);

  // Tick each second so the stage (opening, closing) changes on time for everyone.
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const stage = listing ? liveAuctionStage(listing, now) : null;

  // The item is re-read regularly, and quickly once time is up, so the confirmed winner appears by itself.
  useEffect(() => {
    if (!room?.listing_id || stage === "sold" || stage === "unsold") return;
    const t = setInterval(refresh, stage === "closing" ? 4_000 : 15_000);
    return () => clearInterval(t);
  }, [room?.listing_id, stage, refresh]);

  // Room chat: saved, and delivered live to everyone watching.
  const [chat, setChat] = useState<ChatRow[]>([]);
  useEffect(() => {
    if (!room?.id || !userId) { setChat([]); return; }
    let active = true;
    supabase
      .from("live_chat")
      .select("id, user_id, body, created_at")
      .eq("room_id", room.id)
      .eq("kind", "chat")
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(40)
      .then(({ data }) => { if (active) setChat(((data ?? []) as ChatRow[]).reverse()); });
    const channel = supabase
      .channel(`auction-chat-${room.id}-${tag()}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "live_chat", filter: `room_id=eq.${room.id}` },
        (payload) => {
          const row = payload.new as any;
          if (row.kind !== "chat" || !row.body) return;
          setChat((prev) => (prev.some((l) => l.id === row.id) ? prev : [...prev, row].slice(-60)));
        },
      )
      .subscribe();
    return () => { active = false; supabase.removeChannel(channel); };
  }, [room?.id, userId]);

  const sendChat = useCallback(async (text: string) => {
    const body = text.trim().slice(0, 300);
    if (!userId || !room?.id || !body) return;
    const { error } = await supabase.from("live_chat").insert({ room_id: room.id, user_id: userId, kind: "chat", body });
    if (error) throw new Error(error.message);
  }, [room?.id, userId]);

  // Who is watching right now.
  const [watching, setWatching] = useState(1);
  useEffect(() => {
    if (!room?.id || !userId) return;
    const channel = supabase.channel(`auction-watch-${room.id}`, { config: { presence: { key: userId } } });
    channel
      .on("presence", { event: "sync" }, () => setWatching(Math.max(1, Object.keys(channel.presenceState()).length)))
      .subscribe((status) => { if (status === "SUBSCRIBED") channel.track({ at: Date.now() }); });
    return () => { supabase.removeChannel(channel); };
  }, [room?.id, userId]);

  const feed = useMemo(() => mergeAuctionFeed(chat, bids), [chat, bids]);

  // Names and pictures for the host, bidders and chat authors.
  const [people, setPeople] = useState<Record<string, LiveAuctionPerson>>({});
  const asked = useRef(new Set<string>());
  const idsKey = useMemo(() => {
    const ids = new Set<string>(feed.map((l) => l.userId));
    if (room?.host_id) ids.add(room.host_id);
    if (listing?.current_bidder_id) ids.add(listing.current_bidder_id);
    return [...ids].sort().join(",");
  }, [feed, room?.host_id, listing?.current_bidder_id]);
  useEffect(() => {
    const missing = idsKey.split(",").filter((id) => id && !asked.current.has(id));
    if (!missing.length) return;
    missing.forEach((id) => asked.current.add(id));
    supabase
      .from("profile_directory")
      .select("id, username, avatar_url")
      .in("id", missing)
      .then(async ({ data }) => {
        const rows = (await signMediaDeep((data ?? []) as any[])) as LiveAuctionPerson[];
        setPeople((prev) => ({ ...prev, ...Object.fromEntries(rows.map((p) => [p.id, p])) }));
      });
  }, [idsKey]);

  const endRoom = useCallback(async () => {
    if (!room?.id) return;
    const { error } = await supabase
      .from("live_rooms")
      .update({ status: "ended", is_live: false, ends_at: new Date().toISOString() })
      .eq("id", room.id);
    if (error) throw new Error(error.message);
  }, [room?.id]);

  return {
    room,
    loading: roomQuery.isLoading || (!!room?.listing_id && listingLoading && !listing),
    listing,
    bids,
    stage,
    feed,
    people,
    watching,
    bidderCount: new Set(bids.map((b) => b.bidder_id)).size,
    refresh,
    sendChat,
    endRoom,
  };
};
