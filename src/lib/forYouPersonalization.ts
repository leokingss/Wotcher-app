export interface ForYouActivitySignal {
  author_id: string;
  media_type: string;
  signal: "like" | "dislike" | "comment" | "save" | "watch" | "listen";
  signal_weight: number;
}

/** One watch or listen from the member's private history. */
export interface PlayTimeRow {
  author_id: string;
  media_type: string;
  kind: "watch" | "listen";
  seconds_played: number | string;
  media_seconds: number | string | null;
}

/** When a video or song's length is unknown, this much play counts as the whole of it. */
export const PLAY_TIME_ASSUMED_LENGTH = 60;
/** Replays count, up to one and a half times through. */
export const PLAY_TIME_MAX_SHARE = 1.5;
/** One creator and media type can gain at most this much from play time. */
export const PLAY_TIME_SIGNAL_CAP = 36;

/**
 * How much one watch or listen says about the member's taste: pressing play counts for 1,
 * and the share of the video or song they stayed for adds up to 9 more (a full play is 10).
 */
export const playTimeWeight = (secondsPlayed: number, mediaSeconds?: number | null): number => {
  const seconds = Math.max(0, Number(secondsPlayed) || 0);
  const length = Number(mediaSeconds) > 0 ? Number(mediaSeconds) : PLAY_TIME_ASSUMED_LENGTH;
  const share = Math.min(PLAY_TIME_MAX_SHARE, seconds / length);
  return Math.round((1 + 9 * share) * 10) / 10;
};

/** Turns the member's watch and listen times into For You signals, one per creator, media type and kind. */
export const playTimeSignals = (rows: PlayTimeRow[]): ForYouActivitySignal[] => {
  const totals = new Map<string, ForYouActivitySignal>();
  rows.forEach((row) => {
    const key = `${row.author_id}|${row.media_type}|${row.kind}`;
    const weight = playTimeWeight(Number(row.seconds_played), row.media_seconds === null ? null : Number(row.media_seconds));
    const existing = totals.get(key);
    if (existing) existing.signal_weight = Math.min(PLAY_TIME_SIGNAL_CAP, existing.signal_weight + weight);
    else totals.set(key, { author_id: row.author_id, media_type: row.media_type, signal: row.kind, signal_weight: Math.min(PLAY_TIME_SIGNAL_CAP, weight) });
  });
  return [...totals.values()];
};

export interface ForYouScoringPost {
  id: string;
  user_id: string;
  media_type: string;
  created_at: string;
  like_count: number;
  dislike_count: number;
  comment_count: number;
}

/** Creator activity applies fully; the same media preference adds a smaller boost. */
export const activityBoostForPost = (
  post: Pick<ForYouScoringPost, "user_id" | "media_type">,
  signals: ForYouActivitySignal[],
): number => {
  const total = signals.reduce((sum, signal) => {
    let boost = 0;
    if (signal.author_id === post.user_id) boost += Number(signal.signal_weight);
    if (signal.media_type === post.media_type) boost += Number(signal.signal_weight) * 0.25;
    return sum + boost;
  }, 0);
  return Math.max(-40, Math.min(80, total));
};

/** For You combines personal activity with follows, engagement and recency. */
export const forYouScore = (
  post: Omit<ForYouScoringPost, "id">,
  following: Set<string>,
  signals: ForYouActivitySignal[],
  nowMs = Date.now(),
): number => {
  const ageHrs = Math.max(1, (nowMs - new Date(post.created_at).getTime()) / 36e5);
  const followBoost = following.has(post.user_id) ? 25 : 0;
  const engagement = post.like_count * 1.5 + post.comment_count * 2 - post.dislike_count * 0.5;
  const recency = 30 / Math.pow(ageHrs, 0.5);
  return followBoost + engagement + recency + activityBoostForPost(post, signals);
};

/** Highest score first; equal scores retain their original feed order. */
export const rankForYouPosts = <T extends ForYouScoringPost>(
  posts: T[],
  following: Set<string>,
  signals: ForYouActivitySignal[],
  nowMs = Date.now(),
): T[] => posts
  .map((post, index) => ({ post, index, score: forYouScore(post, following, signals, nowMs) }))
  .sort((a, b) => b.score - a.score || a.index - b.index)
  .map(({ post }) => post);
