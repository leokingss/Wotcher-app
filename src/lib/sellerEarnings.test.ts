import { describe, expect, it } from "vitest";
import { earningStage, sellerNetCents } from "./sellerEarnings";

describe("seller earnings", () => {
  it("pays the seller the winning bid minus the 12% fee", () => {
    expect(sellerNetCents(10000)).toBe(8800);
    expect(sellerNetCents(2599)).toBe(2287);
  });

  it("follows a sale from payment to payout", () => {
    expect(earningStage({ status: "pending", payout_status: "pending_release" })).toBe("awaiting_payment");
    expect(earningStage({ status: "paid", payout_status: "pending_release" })).toBe("to_ship");
    expect(earningStage({ status: "shipped", payout_status: "pending_release" })).toBe("in_transit");
    expect(earningStage({ status: "delivered", payout_status: "pending_release" })).toBe("on_hold");
    expect(earningStage({ status: "delivered", payout_status: "released" })).toBe("paid_out");
  });

  it("does not count refunded, disputed or held sales as paid out", () => {
    expect(earningStage({ status: "delivered", payout_status: "released", refunded_at: "2027-01-01" })).toBe("refunded");
    expect(earningStage({ status: "shipped", payout_status: "disputed" })).toBe("case_open");
    expect(earningStage({ status: "delivered", payout_status: "held" })).toBe("under_review");
    expect(earningStage({ status: "canceled", payout_status: "pending_release" })).toBe("cancelled");
  });
});

import { payoutGroup } from "./sellerEarnings";

describe("payoutGroup", () => {
  it("paid, sent and delivered sales are pending payouts until released", () => {
    expect(payoutGroup({ status: "paid", payout_status: "pending_release" })).toBe("pending");
    expect(payoutGroup({ status: "shipped", payout_status: "pending_release" })).toBe("pending");
    expect(payoutGroup({ status: "delivered", payout_status: "held" })).toBe("pending");
  });
  it("a released payout is history", () => {
    expect(payoutGroup({ status: "delivered", payout_status: "released" })).toBe("history");
  });
  it("unpaid, refunded and cancelled sales are neither", () => {
    expect(payoutGroup({ status: "pending" })).toBe("none");
    expect(payoutGroup({ status: "paid", refunded_at: "2026-01-01" })).toBe("none");
    expect(payoutGroup({ status: "canceled" })).toBe("none");
  });
});
