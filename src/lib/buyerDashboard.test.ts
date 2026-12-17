import { describe, expect, it } from "vitest";
import {
  buyerReadiness, isActiveAuction, isBuyerChat, isPurchase, latestItemPerChat, parseBuyerDashboardTab, purchaseStep,
} from "./buyerDashboard";

describe("isActiveAuction", () => {
  it("keeps open auctions, ones being settled and wins waiting for payment", () => {
    expect(["winning", "outbid", "closing", "won_unpaid"].every((o) => isActiveAuction(o as never))).toBe(true);
  });
  it("drops auctions that are paid for or lost", () => {
    expect(isActiveAuction("won_paid")).toBe(false);
    expect(isActiveAuction("lost")).toBe(false);
  });
});

describe("purchases", () => {
  it("only paid-for orders count as purchases", () => {
    expect(["paid", "shipped", "delivered", "refunded"].every(isPurchase)).toBe(true);
    expect(["pending", "failed", "canceled"].some(isPurchase)).toBe(false);
  });
  it("the buyer confirms delivery once the seller has sent the item", () => {
    expect(purchaseStep({ status: "paid" })).toBe("waiting_for_seller");
    expect(purchaseStep({ status: "shipped" })).toBe("confirm_delivery");
    expect(purchaseStep({ status: "delivered" })).toBe("none");
    expect(purchaseStep({ status: "shipped", refunded_at: "2026-12-01T00:00:00Z" })).toBe("none");
  });
});

describe("buyerReadiness", () => {
  it("buy now needs details and an address, not verification", () => {
    const r = buyerReadiness({ hasDetails: true, hasAddress: true, verification: "none" });
    expect(r.canBuy).toBe(true);
    expect(r.canBid).toBe(false);
    expect(r.missing).toEqual(["Get verified to bid on auctions"]);
  });
  it("bidding needs approved verification", () => {
    expect(buyerReadiness({ hasDetails: true, hasAddress: true, verification: "approved" })).toEqual({ canBuy: true, canBid: true, missing: [] });
    expect(buyerReadiness({ hasDetails: true, hasAddress: true, verification: "pending" }).canBid).toBe(false);
    expect(buyerReadiness({ hasDetails: true, hasAddress: true, verification: "expired" }).canBid).toBe(false);
  });
  it("lists every missing step in order", () => {
    const r = buyerReadiness({ hasDetails: false, hasAddress: false, verification: "none" });
    expect(r.canBuy).toBe(false);
    expect(r.missing).toHaveLength(3);
    expect(r.missing[0]).toBe("Add your name and contact details");
  });
});

describe("buyer chats", () => {
  it("a chat about someone else's item is a buyer chat; about my own item it is not", () => {
    expect(isBuyerChat("seller", "me")).toBe(true);
    expect(isBuyerChat(undefined, "me")).toBe(true);
    expect(isBuyerChat("me", "me")).toBe(false);
  });
  it("keeps the newest item per chat", () => {
    const m = latestItemPerChat([
      { conversation_id: "a", n: 3 }, { conversation_id: "b", n: 2 }, { conversation_id: "a", n: 1 },
    ]);
    expect(m.size).toBe(2);
    expect(m.get("a")?.n).toBe(3);
  });
});

describe("parseBuyerDashboardTab", () => {
  it("falls back to auctions", () => {
    expect(parseBuyerDashboardTab("messages")).toBe("messages");
    expect(parseBuyerDashboardTab("purchases")).toBe("purchases");
    expect(parseBuyerDashboardTab("nope")).toBe("auctions");
    expect(parseBuyerDashboardTab(null)).toBe("auctions");
  });
});
