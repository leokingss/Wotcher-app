import { describe, expect, it } from "vitest";
import {
  MAX_LIVE_TOGETHER_GUESTS, cameraOrder, inviteState, liveInvitePath, liveTogetherError, openSeats, pendingInvites, watchingCount,
} from "./liveTogether";

const g = (user_id: string, status: any) => ({ user_id, status });

describe("go live together", () => {
  it("shows four cameras at most: the host and up to three friends", () => {
    expect(MAX_LIVE_TOGETHER_GUESTS).toBe(3);
    const guests = [g("a", "approved"), g("b", "approved"), g("c", "approved"), g("d", "approved")];
    expect(cameraOrder("host", guests)).toEqual(["host", "a", "b", "c"]);
    expect(cameraOrder("host", [])).toEqual(["host"]);
  });

  it("puts only friends who accepted on camera", () => {
    const guests = [g("a", "invited"), g("b", "approved"), g("c", "declined"), g("d", "removed"), g("e", "left")];
    expect(cameraOrder("host", guests)).toEqual(["host", "b"]);
    expect(pendingInvites(guests)).toEqual(["a"]);
  });

  it("counts an unanswered invitation as a taken seat", () => {
    expect(openSeats([])).toBe(3);
    expect(openSeats([g("a", "invited"), g("b", "approved")])).toBe(1);
    expect(openSeats([g("a", "invited"), g("b", "approved"), g("c", "invited")])).toBe(0);
    expect(openSeats([g("a", "declined"), g("b", "left"), g("c", "removed")])).toBe(3);
  });

  it("lets the host invite a friend only while a seat is open", () => {
    const full = [g("a", "invited"), g("b", "approved"), g("c", "approved")];
    expect(inviteState("z", full)).toBe("full");
    expect(inviteState("a", full)).toBe("invited");
    expect(inviteState("b", full)).toBe("on_camera");
    expect(inviteState("z", [g("a", "declined")])).toBe("can_invite");
    expect(inviteState("a", [g("a", "declined")])).toBe("can_invite");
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
    expect(liveTogetherError("all seats are taken")).toMatch(/three seats/);
    expect(liveTogetherError("only friends can be invited")).toMatch(/follow/);
    expect(liveTogetherError("audience is full")).toMatch(/audience is full/i);
  });
});
