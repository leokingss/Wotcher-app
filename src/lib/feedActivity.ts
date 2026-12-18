import { supabase } from "@/integrations/supabase/client";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isUuid = (value: unknown): value is string =>
  typeof value === "string" && UUID_RE.test(value);

interface MediaActivity {
  kind: "watch" | "listen";
  postId?: string;
  trackId?: string;
  videoId?: string;
}

/** Recording is deliberately non-blocking: a history failure must never stop playback. */
export const recordFeedMediaActivity = async ({ kind, postId, trackId, videoId }: MediaActivity): Promise<void> => {
  const { error } = await supabase.rpc("record_feed_media_activity", {
    _kind: kind,
    _post_id: postId ?? null,
    _track_id: trackId ?? null,
    _video_id: videoId ?? null,
  });
  if (error) return;
};
