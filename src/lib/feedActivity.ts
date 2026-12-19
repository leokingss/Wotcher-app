import { supabase } from "@/integrations/supabase/client";
import { MAX_PLAY_TIME_CHUNK, MIN_PLAY_TIME_REPORT } from "@/lib/playTime";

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

interface PlayTimeReport extends MediaActivity {
  /** Seconds played since the last report. */
  seconds: number;
  /** Full length of the video or song, when the player knows it. */
  mediaSeconds?: number | null;
}

/** Adds play time to the member's private history; failures never interrupt playback. */
export const reportPlayTime = async ({ kind, postId, trackId, videoId, seconds, mediaSeconds }: PlayTimeReport): Promise<void> => {
  if (!(seconds >= MIN_PLAY_TIME_REPORT)) return;
  const { error } = await supabase.rpc("record_feed_media_progress", {
    _kind: kind,
    _post_id: postId ?? null,
    _track_id: trackId ?? null,
    _video_id: videoId ?? null,
    _seconds: Math.min(MAX_PLAY_TIME_CHUNK, seconds),
    _media_seconds: Number.isFinite(mediaSeconds) && (mediaSeconds as number) > 0 ? mediaSeconds : null,
  });
  if (error) return;
};
