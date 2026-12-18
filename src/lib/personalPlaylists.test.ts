import { describe, expect, it } from "vitest";
import { isValidPlaylistName, normalizePlaylistName } from "./personalPlaylists";

describe("personal playlist names", () => {
  it("trims and tidies a member's playlist name", () => {
    expect(normalizePlaylistName("  Late   Night  ")).toBe("Late Night");
  });

  it("rejects an empty name", () => {
    expect(isValidPlaylistName("   ")).toBe(false);
  });

  it("accepts 60 characters and rejects a longer name", () => {
    expect(isValidPlaylistName("a".repeat(60))).toBe(true);
    expect(isValidPlaylistName("a".repeat(61))).toBe(false);
  });
});
