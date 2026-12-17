import { describe, expect, it } from "vitest";
import { hangoutOccupancy, isHangoutMembershipActivity, isInCall, keepsOwnOffer, myHangoutRole } from "./hangout";

const guests = [
  { user_id: "a", status: "approved" as const },
  { user_id: "b", status: "requested" as const },
  { user_id: "c", status: "removed" as const },
  { user_id: "d", status: "left" as const },
];

describe("hang out roles", () => {
  it("only the host and approved guests join the call", () => {
    expect(isInCall(myHangoutRole("host", "host", guests))).toBe(true);
    expect(isInCall(myHangoutRole("a", "host", guests))).toBe(true);
    expect(isInCall(myHangoutRole("b", "host", guests))).toBe(false);
    expect(isInCall(myHangoutRole("c", "host", guests))).toBe(false);
    expect(isInCall(myHangoutRole(null, "host", guests))).toBe(false);
  });

  it("tells waiting, removed and returning members apart", () => {
    expect(myHangoutRole("b", "host", guests)).toBe("waiting");
    expect(myHangoutRole("c", "host", guests)).toBe("removed");
    expect(myHangoutRole("d", "host", guests)).toBe("visitor");
  });

  it("counts only the host and approved guests in the room list", () => {
    expect(hangoutOccupancy("host", guests)).toBe(2);
    expect(hangoutOccupancy("host", [])).toBe(1);
    expect(hangoutOccupancy("host", [...guests, guests[0]])).toBe(2);
  });

  it("uses only membership activity to refresh room seats", () => {
    expect(isHangoutMembershipActivity("join")).toBe(true);
    expect(isHangoutMembershipActivity("leave")).toBe(true);
    expect(isHangoutMembershipActivity("chat")).toBe(false);
  });

  it("exactly one side keeps its offer when both connect at once", () => {
    expect(keepsOwnOffer("a", "b")).toBe(true);
    expect(keepsOwnOffer("b", "a")).toBe(false);
  });
});
