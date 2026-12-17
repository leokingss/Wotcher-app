import { describe, it, expect } from "vitest";
import { musicFilterRule, nextSongReaction, nextTop10Rank, literalMusicSearch } from "./musicLibrary";
describe("music library rules", () => {
  it("singles selects only actual single releases", () => expect(musicFilterRule("singles").releaseType).toBe("single"));
  it("Featured selects artist-pinned songs, not an arbitrary slice", () => expect(musicFilterRule("featured").featured).toBe(true));
  it("Releases includes every release type", () => expect(musicFilterRule("releases")).toEqual({ releaseType: null, featured: false }));
  it("like and dislike replace each other", () => expect(nextSongReaction("like", "dislike")).toBe("dislike"));
  it("selecting the same reaction removes it", () => expect(nextSongReaction("dislike", "dislike")).toBeNull());
  it("Top 10 ignores unranked library saves and fills a vacant rank", () => expect(nextTop10Rank([null, 1, 3])).toBe(2));
  it("a full Top 10 cannot accept an eleventh song", () => expect(nextTop10Rank(Array.from({ length: 10 }, (_, i) => i + 1))).toBeNull());
  it("search treats wildcard characters literally", () => expect(literalMusicSearch("  100%_  ")).toBe("100\\%\\_"));
});
