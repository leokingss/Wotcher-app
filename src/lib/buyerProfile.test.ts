import { describe, expect, it } from "vitest";
import { bidOutcome, buyerDetailsSchema, highestBidPerListing, verificationState } from "./buyerProfile";

const now = new Date("2026-12-17T12:00:00Z");
const later = "2026-12-18T12:00:00Z";
const earlier = "2026-12-16T12:00:00Z";

describe("buyer details", () => {
  it("needs a name, a valid email and a phone number", () => {
    expect(buyerDetailsSchema.safeParse({ full_name: "Lina K", email: "lina@example.com", phone: "+44 7700 900123" }).success).toBe(true);
    expect(buyerDetailsSchema.safeParse({ full_name: "", email: "lina@example.com", phone: "+44 7700 900123" }).success).toBe(false);
    expect(buyerDetailsSchema.safeParse({ full_name: "Lina K", email: "not-an-email", phone: "+44 7700 900123" }).success).toBe(false);
    expect(buyerDetailsSchema.safeParse({ full_name: "Lina K", email: "lina@example.com", phone: "call me" }).success).toBe(false);
  });
});

describe("verification state", () => {
  it("is not submitted without a record", () => {
    expect(verificationState(null, now)).toBe("none");
  });
  it("waits for staff after submitting", () => {
    expect(verificationState({ status: "pending", approved_cap: null, expires_at: null }, now)).toBe("pending");
  });
  it("is approved only with a limit that has not expired", () => {
    expect(verificationState({ status: "approved", approved_cap: 500, expires_at: later }, now)).toBe("approved");
    expect(verificationState({ status: "approved", approved_cap: 500, expires_at: earlier }, now)).toBe("expired");
    expect(verificationState({ status: "approved", approved_cap: null, expires_at: later }, now)).toBe("pending");
  });
  it("reports rejected and withdrawn approvals", () => {
    expect(verificationState({ status: "rejected", approved_cap: null, expires_at: null }, now)).toBe("rejected");
    expect(verificationState({ status: "revoked", approved_cap: 500, expires_at: later }, now)).toBe("revoked");
  });
});

describe("bid outcome", () => {
  const me = "me";
  it("shows who leads while the auction runs", () => {
    expect(bidOutcome({ status: "active", current_bidder_id: me, ends_at: later }, me, false, now)).toBe("winning");
    expect(bidOutcome({ status: "active", current_bidder_id: "other", ends_at: later }, me, false, now)).toBe("outbid");
  });
  it("waits for the result once time is up", () => {
    expect(bidOutcome({ status: "active", current_bidder_id: me, ends_at: earlier }, me, false, now)).toBe("closing");
    expect(bidOutcome({ status: "active", current_bidder_id: "other", ends_at: earlier }, me, false, now)).toBe("lost");
  });
  it("separates a win awaiting payment from a paid one", () => {
    expect(bidOutcome({ status: "sold", current_bidder_id: me, ends_at: earlier }, me, false, now)).toBe("won_unpaid");
    expect(bidOutcome({ status: "sold", current_bidder_id: me, ends_at: earlier }, me, true, now)).toBe("won_paid");
  });
  it("is not won when someone else wins or the auction is cancelled", () => {
    expect(bidOutcome({ status: "sold", current_bidder_id: "other", ends_at: earlier }, me, false, now)).toBe("lost");
    expect(bidOutcome({ status: "cancelled", current_bidder_id: me, ends_at: later }, me, false, now)).toBe("lost");
  });
});

describe("highest bid per auction", () => {
  it("keeps one row per auction with the member's top bid", () => {
    const rows = highestBidPerListing([
      { listing_id: "a", amount: 10 }, { listing_id: "a", amount: 25 }, { listing_id: "b", amount: 5 },
    ]);
    expect(rows).toEqual([{ listing_id: "a", amount: 25 }, { listing_id: "b", amount: 5 }]);
  });
});
