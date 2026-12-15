import { describe, it, expect } from "vitest";
import { rankByInterests, matchReasonFor } from "./feedInterests";

const posts = [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }];

describe("rankByInterests", () => {
  it("puts matching posts first, best match first, and leaves the rest in place", () => {
    const ranked = rankByInterests(posts, [
      { post_id: "a", score: 10, reason: "" },
      { post_id: "c", score: 70, reason: "x" },
      { post_id: "d", score: 95, reason: "y" },
    ]);
    expect(ranked.map((p) => p.id)).toEqual(["d", "c", "a", "b"]);
  });

  it("does not promote a post scoring below 60", () => {
    const ranked = rankByInterests(posts, [{ post_id: "d", score: 59, reason: "" }]);
    expect(ranked.map((p) => p.id)).toEqual(["a", "b", "c", "d"]);
  });

  it("keeps the feed unchanged when there are no matches", () => {
    expect(rankByInterests(posts, [])).toEqual(posts);
  });
});

describe("matchReasonFor", () => {
  it("only gives a reason for matching posts", () => {
    const matches = [
      { post_id: "a", score: 80, reason: "Vintage synths" },
      { post_id: "b", score: 40, reason: "ignored" },
    ];
    expect(matchReasonFor("a", matches)).toBe("Vintage synths");
    expect(matchReasonFor("b", matches)).toBeNull();
    expect(matchReasonFor("z", matches)).toBeNull();
  });
});
