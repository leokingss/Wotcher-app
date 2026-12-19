import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { signMediaDeep } from "@/lib/mediaUrl";
import { LISTING_WITH_IMAGE, Listing } from "@/hooks/useListings";
import { useAuth } from "@/hooks/useAuth";
import { liveEventError } from "@/lib/liveEvents";

export interface LiveEventSummary {
  id: string;
  post_id: string;
  host_id: string;
  hostName: string;
  title: string;
  status: "scheduled" | "live";
  starts_at: string;
}

/** A live room stops counting as live when its host has not checked in for this long. */
const LIVE_STALE_MS = 2 * 60 * 1000;
/** A planned event that never started drops off the lists after this long. */
const MISSED_EVENT_MS = 6 * 60 * 60 * 1000;

/** Every live event that is planned or live now, for post badges and the Live page. */
export const useOpenLiveEvents = () => {
  const { user } = useAuth();
  const query = useQuery({
    queryKey: ["live-events", user?.id],
    enabled: !!user,
    refetchInterval: 60_000,
    queryFn: async (): Promise<LiveEventSummary[]> => {
      const { data, error } = await supabase
        .from("live_rooms")
        .select("id, post_id, host_id, title, status, starts_at, updated_at")
        .eq("kind", "broadcast")
        .not("post_id", "is", null)
        .in("status", ["scheduled", "live"])
        .order("starts_at")
        .order("id")
        .limit(100);
      if (error) throw error;
      const now = Date.now();
      const rows = (data ?? []).filter((r) =>
        r.status === "live"
          ? new Date(r.updated_at).getTime() > now - LIVE_STALE_MS
          : new Date(r.starts_at).getTime() > now - MISSED_EVENT_MS);
      const hostIds = [...new Set(rows.map((r) => r.host_id))];
      const { data: hosts } = hostIds.length
        ? await supabase.from("profile_directory").select("id, username").in("id", hostIds)
        : { data: [] as { id: string; username: string }[] };
      const names = new Map((hosts ?? []).map((h) => [h.id, h.username]));
      return rows.map((r) => ({
        id: r.id,
        post_id: r.post_id!,
        host_id: r.host_id,
        hostName: names.get(r.host_id) ?? "member",
        title: r.title,
        status: r.status as "scheduled" | "live",
        starts_at: r.starts_at,
      }));
    },
  });
  const events = query.data ?? [];
  // A live event wins over a planned one for the same post.
  const byPost = new Map<string, LiveEventSummary>();
  events.forEach((event) => {
    const existing = byPost.get(event.post_id);
    if (!existing || (existing.status !== "live" && event.status === "live")) byPost.set(event.post_id, event);
  });
  return { ...query, events, byPost };
};

export interface EventPost {
  id: string;
  user_id: string;
  image_url: string | null;
  caption: string | null;
  media_type: string;
  text_slides: string[];
}

/** The post an event is about; null when the viewer is not allowed to see it. */
export const useEventPost = (postId: string | null | undefined) =>
  useQuery({
    queryKey: ["live-event-post", postId],
    enabled: !!postId,
    queryFn: async (): Promise<EventPost | null> => {
      const { data, error } = await supabase
        .from("posts")
        .select("id, user_id, image_url, caption, media_type, text_slides")
        .eq("id", postId!)
        .maybeSingle();
      if (error) throw error;
      return data ? ((await signMediaDeep(data)) as EventPost) : null;
    },
  });

/** The items a host features in an event. Each item still follows its own visibility. */
export const useEventItems = (roomId: string, enabled = true) => {
  const client = useQueryClient();
  const key = ["live-event-items", roomId];
  const query = useQuery({
    queryKey: key,
    enabled: enabled && !!roomId,
    refetchInterval: 20_000,
    queryFn: async (): Promise<Listing[]> => {
      const { data: rows, error } = await supabase
        .from("live_room_items")
        .select("listing_id, position, created_at")
        .eq("room_id", roomId)
        .order("position")
        .order("created_at")
        .order("listing_id");
      if (error) throw error;
      const ids = (rows ?? []).map((r) => r.listing_id);
      if (!ids.length) return [];
      const { data: listings, error: listingError } = await supabase.from("listings").select(LISTING_WITH_IMAGE).in("id", ids);
      if (listingError) throw listingError;
      const signed = (await signMediaDeep((listings ?? []) as any[])).map((l: any) => ({ ...l, image_url: l.posts?.image_url ?? null })) as Listing[];
      const found = new Map(signed.map((l) => [l.id, l]));
      return ids.map((id) => found.get(id)).filter(Boolean) as Listing[];
    },
  });

  const change = useMutation({
    mutationFn: async ({ listingId, featured }: { listingId: string; featured: boolean }) => {
      const { error } = featured
        ? await supabase.from("live_room_items").insert({ room_id: roomId, listing_id: listingId, position: (query.data?.length ?? 0) })
        : await supabase.from("live_room_items").delete().eq("room_id", roomId).eq("listing_id", listingId);
      if (error) throw new Error(liveEventError(error.message));
    },
    onSuccess: () => client.invalidateQueries({ queryKey: key }),
  });

  return { ...query, items: query.data ?? [], setFeatured: change.mutateAsync, changing: change.isPending };
};

interface NewEvent {
  hostId: string;
  postId: string;
  title: string;
  /** Null starts the event straight away. */
  startsAt: string | null;
  listingIds: string[];
}

/** Saves a live event and the items it features; returns the room to open. */
export const createLiveEvent = async ({ hostId, postId, title, startsAt, listingIds }: NewEvent): Promise<string> => {
  const { data, error } = await supabase
    .from("live_rooms")
    .insert({
      host_id: hostId,
      kind: "broadcast",
      title,
      post_id: postId,
      ...(startsAt ? { status: "scheduled", is_live: false, starts_at: startsAt } : {}),
    })
    .select("id")
    .single();
  if (error || !data) throw new Error("The event couldn't be saved. Please try again.");
  if (listingIds.length) {
    const { error: itemError } = await supabase
      .from("live_room_items")
      .insert(listingIds.map((listing_id, position) => ({ room_id: data.id, listing_id, position })));
    if (itemError) throw new Error(`The event was saved, but its items were not: ${liveEventError(itemError.message)}`);
  }
  return data.id;
};
