import { describe, expect, it } from "vitest";
import {
  MAX_LIVE_TOGETHER_GUESTS, cameraBitrates, cameraOrder, chatBadge, gridShape, inviteState, liveInvitePath, liveTogetherError,
  openSeats, pendingInvites, waitingRoom, watchingCount,
} from "./liveTogether";

const g = (user_id: string, status: any) => ({ user_id, status });

describe("go live together", () => {
  it("shows the host and more than three guests, up to the guest limit", () => {
    expect(MAX_LIVE_TOGETHER_GUESTS).toBeGreaterThan(3);
    const guests = ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k", "l", "m"].map((id) => g(id, "approved"));
    expect(cameraOrder("host", guests.slice(0, 4))).toEqual(["host", "a", "b", "c", "d"]);
    expect(cameraOrder("host", guests)).toHaveLength(MAX_LIVE_TOGETHER_GUESTS + 1);
    expect(cameraOrder("host", [])).toEqual(["host"]);
  });

  it("puts only friends who accepted on camera", () => {
    const guests = [g("a", "invited"), g("b", "approved"), g("c", "declined"), g("d", "removed"), g("e", "left")];
    expect(cameraOrder("host", guests)).toEqual(["host", "b"]);
    expect(pendingInvites(guests)).toEqual(["a"]);
  });

  it("counts an unanswered invitation as a taken seat", () => {
    const max = MAX_LIVE_TOGETHER_GUESTS;
    expect(openSeats([])).toBe(max);
    expect(openSeats([g("a", "invited"), g("b", "approved")])).toBe(max - 2);
    expect(openSeats(Array.from({ length: max }, (_, i) => g(`m${i}`, i % 2 ? "invited" : "approved")))).toBe(0);
    expect(openSeats([g("a", "declined"), g("b", "left"), g("c", "removed"), g("d", "requested")])).toBe(max);
  });

  it("lets the host invite a friend only while a seat is open", () => {
    const full = [g("a", "invited"), g("b", "approved"), ...Array.from({ length: MAX_LIVE_TOGETHER_GUESTS - 2 }, (_, i) => g(`m${i}`, "approved"))];
    expect(inviteState("z", full)).toBe("full");
    expect(inviteState("a", full)).toBe("invited");
    expect(inviteState("b", full)).toBe("on_camera");
    expect(inviteState("z", [g("a", "declined")])).toBe("can_invite");
    expect(inviteState("a", [g("a", "declined")])).toBe("can_invite");
  });

  it("lines up the waiting room by who asked first, without people on camera or invited", () => {
    const guests = [
      { ...g("late", "requested"), updated_at: "2026-12-18T16:05:00Z" },
      { ...g("first", "requested"), updated_at: "2026-12-18T16:01:00Z" },
      g("cam", "approved"), g("inv", "invited"), g("no", "declined"),
    ];
    expect(waitingRoom(guests)).toEqual(["first", "late"]);
    expect(cameraOrder("host", guests)).toEqual(["host", "cam"]);
  });

  it("divides the shared view to fit the cameras instead of a fixed two-by-two", () => {
    expect(gridShape(1)).toEqual({ cols: 1, rows: 1 });
    expect(gridShape(4)).toEqual({ cols: 2, rows: 2 });
    expect(gridShape(6)).toEqual({ cols: 2, rows: 3 });
    expect(gridShape(8)).toEqual({ cols: 3, rows: 3 });
  });

  it("makes each picture lighter as more cameras join", () => {
    expect(cameraBitrates(4).camera).toBeUndefined();
    expect(cameraBitrates(6).camera).toBeLessThan(500_000);
    expect(cameraBitrates(6).viewer).toBeLessThan(cameraBitrates(4).viewer);
  });

  it("labels chat from the host and from people on camera", () => {
    expect(chatBadge("host", "host", ["host", "a"])).toBe("Host");
    expect(chatBadge("a", "host", ["host", "a"])).toBe("On camera");
    expect(chatBadge("z", "host", ["host", "a"])).toBeNull();
  });

  it("counts the audience as everyone who is not on camera", () => {
    expect(watchingCount(6, 2)).toBe(4);
    expect(watchingCount(1, 2)).toBe(0);
    expect(watchingCount(null, 1)).toBe(0);
  });

  it("opens an invitation in its own room", () => {
    expect(liveInvitePath({ room_id: "abc" })).toBe("/live/abc");
    expect(liveInvitePath({})).toBeNull();
    expect(liveInvitePath(null)).toBeNull();
  });

  it("explains a refusal in plain words", () => {
    expect(liveTogetherError("all seats are taken")).toMatch(/camera seat/);
    expect(liveTogetherError("waiting room is full")).toMatch(/waiting room is full/i);
    expect(liveTogetherError("only friends can be invited")).toMatch(/follow/);
    expect(liveTogetherError("audience is full")).toMatch(/audience is full/i);
  });
});
