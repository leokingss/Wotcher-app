// Interest matching for the "For You" feed: members describe what they're into,
// AI scores each post against it, and matching posts rise to the top.

export const INTERESTS_MAX_LENGTH = 600;

/** A post counts as matching the member's interests from this score up (0-100). */
export const MATCH_THRESHOLD = 60;

export interface InterestMatch {
  post_id: string;
  score: number;
  reason: string;
}

/**
 * Matching posts come first, best match first; everything else keeps the order
 * it already had and follows after. Posts with equal scores keep their order.
 */
export const rankByInterests = <T extends { id: string }>(posts: T[], matches: InterestMatch[]): T[] => {
  const scoreById = new Map(matches.map((m) => [m.post_id, m.score]));
  const isMatch = (p: T) => (scoreById.get(p.id) ?? 0) >= MATCH_THRESHOLD;
  const matched = posts
    .map((post, index) => ({ post, index }))
    .filter(({ post }) => isMatch(post))
    .sort((a, b) => scoreById.get(b.post.id)! - scoreById.get(a.post.id)! || a.index - b.index)
    .map(({ post }) => post);
  return [...matched, ...posts.filter((p) => !isMatch(p))];
};

/** Reason to show on a post, or null when the post is not a match. */
export const matchReasonFor = (postId: string, matches: InterestMatch[]): string | null => {
  const m = matches.find((x) => x.post_id === postId);
  if (!m || m.score < MATCH_THRESHOLD) return null;
  return m.reason.trim() || "Matches your interests";
};
