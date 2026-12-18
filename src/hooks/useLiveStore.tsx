import { createContext, useContext, useEffect, useMemo, useRef, useState, ReactNode, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { mockLiveRooms, mockScheduledAuctions, sampleBidderNames, sampleChatLines, LiveRoom, ScheduledAuction } from "@/data/mockLive";
import { useAuth } from "@/hooks/useAuth";
import { hangoutOccupancy, isHangoutMembershipActivity } from "@/lib/hangout";
import { isAuctionRoomOpen } from "@/lib/liveAuction";
import { signMediaDeep } from "@/lib/mediaUrl";

export type FeedEvent =
  | { id: string; kind: "chat"; user: string; avatar: string; text: string; at: number }
  | { id: string; kind: "bid"; user: string; avatar: string; amount: number; at: number }
  | { id: string; kind: "join"; user: string; avatar: string; at: number };

interface LiveStore {
  rooms: LiveRoom[];
  getRoom: (id: string) => LiveRoom | undefined;
  feed: Record<string, FeedEvent[]>;
  placeBid: (roomId: string, amount: number, user?: { name: string; avatar: string }) => void;
  sendChat: (roomId: string, text: string, user?: { name: string; avatar: string }) => void;
  addRoom: (room: LiveRoom) => void;
  refreshRooms: () => Promise<void>;
  scheduledAuctions: ScheduledAuction[];
  addScheduledAuction: (s: ScheduledAuction) => void;
}

const Ctx = createContext<LiveStore | null>(null);

const AV = (s: string) => `https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(s)}`;
export const HANGOUT_STALE_MS = 2 * 60 * 1000;
const DEFAULT_HANGOUT_COVER = "https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=900&h=1200&fit=crop";
const uid = () => Math.random().toString(36).slice(2, 10);

/** Real live auctions: rooms a seller opened on one of their own running auctions. */
const fetchAuctionRooms = async (): Promise<LiveRoom[] | null> => {
  const { data, error } = await supabase
    .from("live_rooms")
    .select("id, host_id, title, status, listing_id, listings:listing_id(id, title, starting_bid, current_bid, starts_at, ends_at, status, posts:post_id(image_url))")
    .eq("kind", "auction")
    .eq("status", "live")
    .order("created_at", { ascending: false })
    .limit(30);
  if (error) return null;
  const rows = ((await signMediaDeep((data ?? []) as any[])) as any[]).filter((r) => isAuctionRoomOpen(r.status, r.listings));
  if (!rows.length) return [];
  const [{ data: hosts }, { data: bids }] = await Promise.all([
    supabase.from("profile_directory").select("id, username, avatar_url").in("id", [...new Set(rows.map((r) => r.host_id))]),
    supabase.from("bids").select("listing_id, bidder_id").in("listing_id", rows.map((r) => r.listing_id)).limit(1000),
  ]);
  const hostMap = new Map(((await signMediaDeep((hosts ?? []) as any[])) as any[]).map((h) => [h.id, h]));
  const bidders = new Map<string, Set<string>>();
  (bids ?? []).forEach((b) => bidders.set(b.listing_id, (bidders.get(b.listing_id) ?? new Set()).add(b.bidder_id)));
  return rows.map((r) => {
    const h: any = hostMap.get(r.host_id);
    const name = h?.username ?? "seller";
    const l = r.listings;
    const image = l.posts?.image_url ?? DEFAULT_HANGOUT_COVER;
    const count = bidders.get(l.id)?.size ?? 0;
    return {
      id: r.id,
      kind: "auction" as const,
      title: r.title,
      host: { id: r.host_id, name, avatar: h?.avatar_url ?? AV(name) },
      cover: image,
      viewers: 1 + count,
      bidders: count,
      endsAt: l.ends_at,
      item: {
        id: l.id,
        title: l.title,
        image,
        startingBid: Number(l.starting_bid ?? 0),
        topBid: Number(l.current_bid ?? l.starting_bid ?? 0),
      },
      bidders_avatars: [],
      real: true,
    };
  });
};

const fetchListeningRooms = async (): Promise<LiveRoom[] | null> => {
  const { data, error } = await supabase
    .from("live_rooms")
    .select("id, host_id, title, cover_url, viewer_count, auto_join, description, ends_at, sync_track_id")
    .eq("kind", "sync")
    .eq("status", "live")
    .order("created_at", { ascending: false })
    .limit(30);
  if (error) return null;
  const rows = data ?? [];
  const hostIds = [...new Set(rows.map((r) => r.host_id))];
  const trackIds = [...new Set(rows.map((r) => r.sync_track_id).filter(Boolean))] as string[];
  const [{ data: hosts }, { data: tracks }] = await Promise.all([
    hostIds.length ? supabase.from("profile_directory").select("id, username, display_name, avatar_url").in("id", hostIds) : Promise.resolve({ data: [] as any[] }),
    trackIds.length ? supabase.from("tracks").select("id, cover_url").in("id", trackIds) : Promise.resolve({ data: [] as any[] }),
  ]);
  const signedTracks = await signMediaDeep((tracks ?? []) as any[]);
  const hostMap = new Map((hosts ?? []).map((h: any) => [h.id, h]));
  const trackMap = new Map(signedTracks.map((t: any) => [t.id, t]));
  return rows.map((r) => {
    const host: any = hostMap.get(r.host_id);
    const track: any = trackMap.get(r.sync_track_id);
    const name = host?.username ?? "member";
    return {
      id: r.id,
      kind: "sync" as const,
      title: r.title,
      host: { id: r.host_id, name, avatar: host?.avatar_url ?? AV(name) },
      cover: track?.cover_url ?? r.cover_url ?? host?.avatar_url ?? DEFAULT_HANGOUT_COVER,
      viewers: Math.max(1, r.viewer_count ?? 1),
      bidders: 0,
      endsAt: r.ends_at ?? new Date(Date.now() + 60 * 60 * 1000).toISOString(),
      bidders_avatars: [],
      autoJoin: r.auto_join,
      description: r.description ?? undefined,
      real: true,
    };
  });
};

export const LiveProvider = ({ children }: { children: ReactNode }) => {
  const { user } = useAuth();
  const userId = user?.id;
  const [demoRooms, setRooms] = useState<LiveRoom[]>(mockLiveRooms);
  const [hangoutRooms, setRealRooms] = useState<LiveRoom[]>([]);
  const [auctionRooms, setAuctionRooms] = useState<LiveRoom[]>([]);
  const [listeningRooms, setListeningRooms] = useState<LiveRoom[]>([]);
  const realRooms = useMemo(() => [...auctionRooms, ...listeningRooms, ...hangoutRooms], [auctionRooms, listeningRooms, hangoutRooms]);

  // Real rooms that members have opened: live auctions, and Hang Outs (hosts refresh those while live).
  const refreshRooms = useCallback(async () => {
    fetchAuctionRooms().then((found) => { if (found) setAuctionRooms(found); });
    fetchListeningRooms().then((found) => { if (found) setListeningRooms(found); });
    const fresh = new Date(Date.now() - HANGOUT_STALE_MS).toISOString();
    const { data, error } = await supabase
      .from("live_rooms")
      .select("id, host_id, kind, title, cover_url, viewer_count, auto_join")
      .in("kind", ["together", "broadcast"])
      .eq("status", "live")
      .gt("updated_at", fresh)
      .order("created_at", { ascending: false })
      .limit(30);
    if (error) return;
    const rows = data ?? [];
    const roomIds = rows.map((r) => r.id);
    let approvedByRoom: Map<string, { user_id: string; status: "approved" }[]> | null = null;
    if (userId && roomIds.length) {
      const { data: approved, error: guestError } = await supabase
        .from("live_room_guests")
        .select("room_id, user_id")
        .in("room_id", roomIds)
        .eq("status", "approved");
      if (!guestError) {
        approvedByRoom = new Map(roomIds.map((id) => [id, []]));
        (approved ?? []).forEach((g) => {
          approvedByRoom?.get(g.room_id)?.push({ user_id: g.user_id, status: "approved" });
        });
      }
    }
    const hostIds = [...new Set(rows.map((r) => r.host_id))];
    const { data: hosts } = hostIds.length
      ? await supabase.from("profile_directory").select("id, username, display_name, avatar_url").in("id", hostIds)
      : { data: [] as any[] };
    const hostMap = new Map((hosts ?? []).map((h: any) => [h.id, h]));
    setRealRooms(rows.map((r) => {
      const h: any = hostMap.get(r.host_id);
      const name = h?.username ?? "member";
      const approvedGuests = approvedByRoom?.get(r.id);
      return {
        id: r.id,
        kind: (r.kind === "broadcast" ? "broadcast" : "together") as "broadcast" | "together",
        title: r.title,
        host: { id: r.host_id, name, avatar: h?.avatar_url ?? AV(name) },
        cover: r.cover_url ?? h?.avatar_url ?? DEFAULT_HANGOUT_COVER,
        // A broadcast counts its audience too; a Hang Out counts only the people in it.
        viewers: approvedGuests && r.kind !== "broadcast"
          ? hangoutOccupancy(r.host_id, approvedGuests)
          : Math.max(1, r.viewer_count ?? 1),
        bidders: 0,
        endsAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
        bidders_avatars: [],
        autoJoin: r.auto_join,
        real: true,
      };
    }));
  }, [userId]);

  useEffect(() => {
    refreshRooms();
    const t = setInterval(refreshRooms, 30_000);
    return () => clearInterval(t);
  }, [refreshRooms]);

  // A new, renamed or ended Hang Out updates every open room list immediately.
  useEffect(() => {
    let timer: number | undefined;
    const ring = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(refreshRooms, 120);
    };
    const channel = supabase
      .channel(`hangout-list-rooms-${uid()}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "live_rooms" }, ring)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "live_rooms" }, ring)
      .subscribe();
    return () => {
      window.clearTimeout(timer);
      supabase.removeChannel(channel);
    };
  }, [refreshRooms]);

  const realRoomKey = useMemo(() => [...hangoutRooms, ...listeningRooms].map((r) => r.id).join(","), [hangoutRooms, listeningRooms]);

  // A new bid on a live auction updates its price on every open room list.
  const auctionItemKey = useMemo(() => auctionRooms.map((r) => r.item?.id).filter(Boolean).join(","), [auctionRooms]);
  useEffect(() => {
    if (!userId || !auctionItemKey) return;
    let timer: number | undefined;
    const channel = supabase
      .channel(`live-auction-list-bids-${uid()}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "bids", filter: `listing_id=in.(${auctionItemKey})` },
        () => {
          window.clearTimeout(timer);
          timer = window.setTimeout(refreshRooms, 120);
        },
      )
      .subscribe();
    return () => {
      window.clearTimeout(timer);
      supabase.removeChannel(channel);
    };
  }, [userId, auctionItemKey, refreshRooms]);

  // Join/leave chat entries are readable by room viewers, unlike old guest rows.
  // They act as a doorbell so other people's departures refresh the seat count too.
  useEffect(() => {
    if (!userId || !realRoomKey) return;
    let timer: number | undefined;
    const channel = supabase
      .channel(`hangout-list-members-${uid()}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "live_chat", filter: `room_id=in.(${realRoomKey})` },
        (payload) => {
          if (!isHangoutMembershipActivity((payload.new as any).kind)) return;
          window.clearTimeout(timer);
          timer = window.setTimeout(refreshRooms, 120);
        },
      )
      .subscribe();
    return () => {
      window.clearTimeout(timer);
      supabase.removeChannel(channel);
    };
  }, [userId, realRoomKey, refreshRooms]);

  const rooms = useMemo(() => [...realRooms, ...demoRooms.filter((r) => r.kind !== "sync")], [realRooms, demoRooms]);
  const [scheduledAuctions, setScheduledAuctions] = useState<ScheduledAuction[]>(mockScheduledAuctions);
  const [feed, setFeed] = useState<Record<string, FeedEvent[]>>({});
  const roomsRef = useRef(rooms);
  roomsRef.current = demoRooms;

  const pushEvent = useCallback((roomId: string, ev: FeedEvent) => {
    setFeed((prev) => {
      const next = [...(prev[roomId] ?? []), ev].slice(-80);
      return { ...prev, [roomId]: next };
    });
  }, []);

  const placeBid: LiveStore["placeBid"] = useCallback((roomId, amount, user) => {
    const u = user ?? { name: "you", avatar: AV("you") };
    setRooms((prev) =>
      prev.map((r) => {
        if (r.id !== roomId || !r.item) return r;
        if (amount <= r.item.topBid) return r;
        // anti-snipe: extend by 10s if <10s left
        const remaining = new Date(r.endsAt).getTime() - Date.now();
        const endsAt = remaining > 0 && remaining < 10_000
          ? new Date(Date.now() + 10_000).toISOString()
          : r.endsAt;
        return {
          ...r,
          endsAt,
          bidders: r.bidders + (r.item.topBidderId === u.name ? 0 : 1),
          item: { ...r.item, topBid: amount, topBidderId: u.name },
        };
      })
    );
    pushEvent(roomId, { id: uid(), kind: "bid", user: u.name, avatar: u.avatar, amount, at: Date.now() });
  }, [pushEvent]);

  const sendChat: LiveStore["sendChat"] = useCallback((roomId, text, user) => {
    const u = user ?? { name: "you", avatar: AV("you") };
    pushEvent(roomId, { id: uid(), kind: "chat", user: u.name, avatar: u.avatar, text, at: Date.now() });
  }, [pushEvent]);

  // Simulated live activity
  useEffect(() => {
    const t = setInterval(() => {
      const live = roomsRef.current;
      if (!live.length) return;
      const r = live[Math.floor(Math.random() * live.length)];
      const name = sampleBidderNames[Math.floor(Math.random() * sampleBidderNames.length)];
      const avatar = AV(name);
      const roll = Math.random();
      if (r.kind === "auction" && r.item && roll < 0.45) {
        const bump = [5, 5, 10, 10, 20][Math.floor(Math.random() * 5)];
        placeBid(r.id, r.item.topBid + bump, { name, avatar });
      } else if (roll < 0.9) {
        const text = sampleChatLines[Math.floor(Math.random() * sampleChatLines.length)];
        sendChat(r.id, text, { name, avatar });
      } else {
        pushEvent(r.id, { id: uid(), kind: "join", user: name, avatar, at: Date.now() });
      }
      // viewer drift
      setRooms((prev) =>
        prev.map((rm) =>
          rm.id === r.id ? { ...rm, viewers: Math.max(1, rm.viewers + (Math.random() < 0.5 ? -1 : 2)) } : rm
        )
      );
    }, 2200);
    return () => clearInterval(t);
  }, [placeBid, sendChat, pushEvent]);

  const value = useMemo<LiveStore>(() => ({
    rooms,
    getRoom: (id) => rooms.find((r) => r.id === id),
    feed,
    placeBid,
    sendChat,
    addRoom: (r) => setRooms((prev) => [r, ...prev]),
    refreshRooms,
    scheduledAuctions,
    addScheduledAuction: (s) => setScheduledAuctions((prev) => [s, ...prev]),
  }), [rooms, feed, placeBid, sendChat, scheduledAuctions, refreshRooms]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
};

export const useLive = () => {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useLive must be used inside LiveProvider");
  return ctx;
};
