import { describe, expect, it } from "vitest";
import { systemNotificationText } from "./marketNotifications";

describe("systemNotificationText", () => {
  it("tells the seller their auction has opened", () => {
    expect(systemNotificationText("auction_opened", {})).toBe("Your auction is now open for bids");
  });
  it("shows the payout amount the seller receives", () => {
    expect(systemNotificationText("payout_sent", { amount_cents: 1100, currency: "usd" })).toBe("Your payout of $11.00 is on its way to your bank");
  });
  it("leaves member actions to their own wording", () => {
    expect(systemNotificationText("outbid", {})).toBeNull();
  });
});
