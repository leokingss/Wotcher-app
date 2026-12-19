import { activityBoostForPost, forYouScore, rankForYouPosts, ForYouActivitySignal, playTimeSignals, playTimeWeight } from "./forYouPersonalization";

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

describe("For You play time", () => {
  it("counts pressing play for 1 and a full play for 10", () => {
    expect(playTimeWeight(0, 200)).toBe(1);
    expect(playTimeWeight(200, 200)).toBe(10);
  });

  it("grows with the share watched, not the raw seconds", () => {
    expect(playTimeWeight(30, 60)).toBe(5.5);
    expect(playTimeWeight(30, 300)).toBe(1.9);
  });

  it("counts replays up to one and a half times through", () => {
    expect(playTimeWeight(90, 60)).toBe(14.5);
    expect(playTimeWeight(600, 60)).toBe(14.5);
  });

  it("treats 60 seconds as the whole when the length is unknown", () => {
    expect(playTimeWeight(60, null)).toBe(10);
    expect(playTimeWeight(15)).toBe(3.3);
  });

  it("adds up plays per creator, media type and kind, up to the cap", () => {
    const row = (seconds: number, kind: "watch" | "listen" = "watch") =>
      ({ author_id: "author-a", media_type: "video", kind, seconds_played: seconds, media_seconds: 100 });
    expect(playTimeSignals([row(100), row(50)])).toEqual([
      { author_id: "author-a", media_type: "video", signal: "watch", signal_weight: 15.5 },
    ]);
    expect(playTimeSignals([row(100), row(100), row(100), row(100)])[0].signal_weight).toBe(36);
    expect(playTimeSignals([row(100), row(100, "listen")])).toHaveLength(2);
  });

  it("ranks a creator watched to the end above one skipped after a moment", () => {
    const post = (id: string, author: string) => ({ ...basePost, id, user_id: author, media_type: "video" });
    const signals = playTimeSignals([
      { author_id: "skipped", media_type: "video", kind: "watch", seconds_played: 2, media_seconds: 120 },
      { author_id: "finished", media_type: "video", kind: "watch", seconds_played: 120, media_seconds: 120 },
    ]);
    const ranked = rankForYouPosts([post("1", "skipped"), post("2", "finished")], new Set(), signals, NOW);
    expect(ranked.map((p) => p.id)).toEqual(["2", "1"]);
  });
});
