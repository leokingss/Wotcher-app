import { describe, expect, it } from "vitest";
import { formatClock, isLibraryTrackId, nextInQueue, previousInQueue } from "./playerQueue";

const top10 = [{ id: "a" }, { id: "b" }, { id: "c" }];

describe("nextInQueue", () => {
  it("moves on to the next saved song", () => {
    expect(nextInQueue(top10, "a")).toEqual({ id: "b" });
    expect(nextInQueue(top10, "b")).toEqual({ id: "c" });
  });
  it("stops after the last song", () => {
    expect(nextInQueue(top10, "c")).toBeNull();
  });
  it("stops when the song is not in the list", () => {
    expect(nextInQueue(top10, "zzz")).toBeNull();
    expect(nextInQueue([], "a")).toBeNull();
  });
});

describe("isLibraryTrackId", () => {
  it("accepts uploaded song ids only", () => {
    expect(isLibraryTrackId("22222222-2222-2222-2222-222222222207")).toBe(true);
    expect(isLibraryTrackId("trk-1")).toBe(false);
    expect(isLibraryTrackId(7)).toBe(false);
  });
});

describe("formatClock", () => {
  it("formats positions", () => {
    expect(formatClock(0)).toBe("0:00");
    expect(formatClock(65)).toBe("1:05");
    expect(formatClock(NaN)).toBe("0:00");
  });
});

describe("previous song", () => {
  const queue = [{ id: "a" }, { id: "b" }, { id: "c" }];
  it("goes back one song near the start of a song", () => {
    expect(previousInQueue(queue, "b", 1)).toEqual({ id: "a" });
  });
  it("restarts the song once it has played for a few seconds", () => {
    expect(previousInQueue(queue, "b", 10)).toBe("restart");
  });
  it("restarts the first song and a song played on its own", () => {
    expect(previousInQueue(queue, "a", 0)).toBe("restart");
    expect(previousInQueue([], "a", 0)).toBe("restart");
  });
});
