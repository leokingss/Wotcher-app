import { describe, expect, it } from "vitest";
import { listeningPosition, needsListeningCorrection } from "./listening";

describe("shared listening playback", () => {
  it("keeps a paused song at its saved position", () => {
    expect(listeningPosition({ sync_playing: false, sync_position_seconds: 42, sync_changed_at: "2026-01-01T00:00:00Z" }, Date.parse("2026-01-01T00:10:00Z"))).toBe(42);
  });

  it("advances a playing song from the host's timestamp", () => {
    expect(listeningPosition({ sync_playing: true, sync_position_seconds: "42", sync_changed_at: "2026-01-01T00:00:00Z" }, Date.parse("2026-01-01T00:00:03Z"))).toBe(45);
  });

  it("never moves a song backwards because a timestamp is in the future", () => {
    expect(listeningPosition({ sync_playing: true, sync_position_seconds: 8, sync_changed_at: "2026-01-01T00:01:00Z" }, Date.parse("2026-01-01T00:00:00Z"))).toBe(8);
  });

  it("corrects meaningful drift but ignores network jitter", () => {
    expect(needsListeningCorrection(10, 10.8)).toBe(false);
    expect(needsListeningCorrection(10, 12)).toBe(true);
  });
});
