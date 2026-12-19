import { signMediaDeep, signedQuery } from "@/lib/mediaUrl";
import { useEffect, useState, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "./useAuth";
import { ForYouActivitySignal, PlayTimeRow, playTimeSignals, rankForYouPosts } from "@/lib/forYouPersonalization";

export type PostMediaType = "image" | "video" | "audio" | "text";

export interface PostListingSummary {
  id: string;
  type: "fixed" | "auction";
  status: "active" | "sold" | "ended" | "cancelled";
  price: number | null;
  current_bid: number | null;
  starts_at?: string | null;
  ends_at: string | null;
  title: string | null;
  category?: string;
}

export interface PostTaggedLocation {
  id: string;
  name: string;
  city: string | null;
  country: string | null;
}

export interface FeedPost {
  id: string;
  user_id: string;
  caption: string | null;
  location: string | null;
  image_url: string | null;
  media_type: PostMediaType;
  /** The full text of a text post, or null for a photo, video or song. */
  text_content: string | null;
  /** The text post split into slides, at most 10. Empty for other posts. */
  text_slides: string[];
  created_at: string;
  audience_circle: "private" | "family" | "friends" | "groups" | null;
  profile: {
    username: string;
    display_name: string | null;
    avatar_url: string | null;
  } | null;
  tagged_location: PostTaggedLocation | null;
  like_count: number;
  dislike_count: number;
  comment_count: number;
  my_reaction: "like" | "dislike" | null;
  listing: PostListingSummary | null;
}

export type FeedMode = "live" | "popular" | "algorithm";

export const usePosts = (filterUserId?: string, mode: FeedMode = "live") => {
  const { user } = useAuth();
  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const fetchPosts = useCallback(async () => {
    setLoading(true);

    // Popular looks back 30 days, Live/Algorithm pull recent 50
    let q = supabase
      .from("posts")
      .select("id, user_id, caption, location, location_id, image_url, media_type, text_content, text_slides, created_at, audience_circle, profile:profiles!posts_user_id_fkey(username, display_name, avatar_url), tagged_location:locations!posts_location_id_fkey(id, name, city, country)")
      .order("created_at", { ascending: false });

    if (filterUserId) {
      q = q.eq("user_id", filterUserId).limit(50);
    } else if (mode === "popular") {
      const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
      q = q.gte("created_at", since).limit(200);
    } else {
      q = q.limit(50);
    }

    const { data: rawPostRows, error: loadError } = await q;
    setError(!!loadError);
    const postRows = rawPostRows ? await signMediaDeep(rawPostRows) : rawPostRows;
    if (!postRows) {
      setPosts([]);
      setLoading(false);
      return;
    }
    const ids = postRows.map((p) => p.id);

    const followingPromise = (mode === "algorithm" && user)
      ? supabase.from("follows").select("following_id").eq("follower_id", user.id).eq("status", "accepted")
      : Promise.resolve({ data: [] as any[] });
    const activityPromise = (mode === "algorithm" && user)
      ? supabase.rpc("for_you_activity_signals")
      : Promise.resolve({ data: [] as ForYouActivitySignal[] });
    // How long the member stayed with each video and song decides how much it counts.
    const playTimePromise = (mode === "algorithm" && user)
      ? supabase.rpc("for_you_play_time")
      : Promise.resolve({ data: [] as PlayTimeRow[] });

    const [reactions, comments, mine, follows, listings, activity, playTime] = await Promise.all([
      supabase.from("post_reactions").select("post_id, reaction").in("post_id", ids),
      supabase.from("comments").select("post_id").in("post_id", ids),
      user
        ? supabase.from("post_reactions").select("post_id, reaction").in("post_id", ids).eq("user_id", user.id)
        : Promise.resolve({ data: [] as any[] }),
      followingPromise,
      supabase
        .from("listings")
        .select("id, post_id, type, status, price, current_bid, starts_at, ends_at, title, category, created_at")
        .in("post_id", ids)
        .in("status", ["active", "sold", "ended"])
        .order("created_at", { ascending: false }),
      activityPromise,
      playTimePromise,
    ]);
    const likeMap = new Map<string, number>();
    const dislikeMap = new Map<string, number>();
    (reactions.data ?? []).forEach((r: any) => {
      const m = r.reaction === "like" ? likeMap : dislikeMap;
      m.set(r.post_id, (m.get(r.post_id) ?? 0) + 1);
    });
    const commentMap = new Map<string, number>();
    (comments.data ?? []).forEach((c: any) => commentMap.set(c.post_id, (commentMap.get(c.post_id) ?? 0) + 1));
    const myMap = new Map<string, "like" | "dislike">();
    (mine.data ?? []).forEach((r: any) => myMap.set(r.post_id, r.reaction));
    const followingSet = new Set<string>(((follows.data ?? []) as any[]).map((f) => f.following_id));
    const listingMap = new Map<string, PostListingSummary>();
    ((listings.data ?? []) as any[]).forEach((l) => {
      if (l.post_id && !listingMap.has(l.post_id)) {
        listingMap.set(l.post_id, {
          id: l.id, type: l.type, status: l.status,
          price: l.price, current_bid: l.current_bid, starts_at: l.starts_at, ends_at: l.ends_at,
          title: l.title ?? null,
          category: l.category ?? "other",
        });
      }
    });

    let result: FeedPost[] = postRows.map((p: any) => ({
      ...p,
      media_type: (p.media_type ?? "image") as PostMediaType,
      text_content: p.text_content ?? null,
      text_slides: Array.isArray(p.text_slides) ? p.text_slides : [],
      profile: p.profile,
      like_count: likeMap.get(p.id) ?? 0,
      dislike_count: dislikeMap.get(p.id) ?? 0,
      comment_count: commentMap.get(p.id) ?? 0,
      my_reaction: myMap.get(p.id) ?? null,
      listing: listingMap.get(p.id) ?? null,
    }));

    if (mode === "popular") {
      // Hot score: engagement weighted, slight recency boost
      const score = (p: FeedPost) => {
        const ageHrs = Math.max(1, (Date.now() - new Date(p.created_at).getTime()) / 36e5);
        const engagement = p.like_count * 2 + p.comment_count * 3 - p.dislike_count;
        return engagement / Math.pow(ageHrs, 0.4);
      };
      result = [...result].sort((a, b) => score(b) - score(a)).slice(0, 50);
    } else if (mode === "algorithm") {
      // Personal activity joins follows, engagement and recency; interest matches are ranked later.
      result = rankForYouPosts(
        result,
        followingSet,
        [
          ...((activity.data ?? []) as ForYouActivitySignal[]).map((s) => ({
            ...s,
            signal_weight: Number(s.signal_weight),
          })),
          ...playTimeSignals((playTime.data ?? []) as PlayTimeRow[]),
        ],
      );
    }
    // "live" stays in chronological order from the query

    setPosts(result);
    setLoading(false);
  }, [filterUserId, user, mode]);

  useEffect(() => {
    fetchPosts();
  }, [fetchPosts]);

  return { posts, loading, error, refresh: fetchPosts };
};

export const togglePostReaction = async (
  postId: string,
  userId: string,
  current: "like" | "dislike" | null,
  next: "like" | "dislike"
) => {
  if (current === next) {
    await supabase.from("post_reactions").delete().eq("post_id", postId).eq("user_id", userId);
    return null;
  }
  await supabase.from("post_reactions").upsert({ post_id: postId, user_id: userId, reaction: next });
  return next;
};
