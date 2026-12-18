import { activityBoostForPost, forYouScore, rankForYouPosts, ForYouActivitySignal } from "./forYouPersonalization";

const NOW = new Date("2026-12-18T17:00:00Z").getTime();
const basePost = {
  user_id: "author-a",
  media_type: "image",
  created_at: "2026-12-18T16:00:00Z",
  like_count: 0,
  dislike_count: 0,
  comment_count: 0,
};

const signal = (kind: ForYouActivitySignal["signal"], weight: number): ForYouActivitySignal => ({
  author_id: "author-a",
  media_type: "image",
  signal: kind,
  signal_weight: weight,
});

describe("For You personal activity", () => {
  it.each([
    ["a like", signal("like", 5)],
    ["a comment", signal("comment", 9)],
    ["a save", signal("save", 12)],
    ["a watch", signal("watch", 5)],
    ["a listen", signal("listen", 6)],
  ])("%s raises matching content", (_label, activity) => {
    expect(forYouScore(basePost, new Set(), [activity], NOW)).toBeGreaterThan(
      forYouScore(basePost, new Set(), [], NOW),
    );
  });

  it("a dislike lowers matching content", () => {
    expect(forYouScore(basePost, new Set(), [signal("dislike", -8)], NOW)).toBeLessThan(
      forYouScore(basePost, new Set(), [], NOW),
    );
  });

  it("also learns a media preference independently of the author", () => {
    const audioPreference: ForYouActivitySignal = {
      author_id: "someone-else",
      media_type: "image",
      signal: "listen",
      signal_weight: 6,
    };
    expect(activityBoostForPost(basePost, [audioPreference])).toBe(1.5);
  });

  it("ranks a creator the member interacts with ahead of an otherwise equal post", () => {
    const posts = [
      { ...basePost, id: "other", user_id: "author-b" },
      { ...basePost, id: "familiar", user_id: "author-a" },
    ];
    expect(rankForYouPosts(posts, new Set(), [signal("save", 12)], NOW).map((p) => p.id)).toEqual([
      "familiar",
      "other",
    ]);
  });

  it("keeps the existing follow, engagement and recency inputs", () => {
    expect(forYouScore(basePost, new Set(["author-a"]), [], NOW)).toBeGreaterThan(
      forYouScore(basePost, new Set(), [], NOW),
    );
    expect(forYouScore({ ...basePost, like_count: 4 }, new Set(), [], NOW)).toBeGreaterThan(
      forYouScore(basePost, new Set(), [], NOW),
    );
  });
});
