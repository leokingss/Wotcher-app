export interface ForYouActivitySignal {
  author_id: string;
  media_type: string;
  signal: "like" | "dislike" | "comment" | "save" | "watch" | "listen";
  signal_weight: number;
}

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
