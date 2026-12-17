import { describe, expect, it } from "vitest";
import { countToSend, itemState, parseDashboardTab, saleStep, showsInShop } from "./sellerDashboard";

const NOW = new Date("2026-12-17T12:00:00Z").getTime();
const at = (h: number) => new Date(NOW + h * 3_600_000).toISOString();

describe("itemState", () => {
  it("a fixed-price active item is on sale", () => {
    expect(itemState({ type: "fixed", status: "active" }, NOW)).toBe("on_sale");
  });
  it("an auction is scheduled before its start and open between start and end", () => {
    expect(itemState({ type: "auction", status: "active", starts_at: at(1), ends_at: at(5) }, NOW)).toBe("scheduled");
    expect(itemState({ type: "auction", status: "active", starts_at: at(-1), ends_at: at(5) }, NOW)).toBe("live");
  });
  it("an auction past its end time is ended even if still marked active", () => {
    expect(itemState({ type: "auction", status: "active", starts_at: at(-5), ends_at: at(-1) }, NOW)).toBe("ended_unsold");
  });
  it("sold and cancelled items keep their own state", () => {
    expect(itemState({ type: "auction", status: "sold", ends_at: at(-1) }, NOW)).toBe("sold");
    expect(itemState({ type: "fixed", status: "cancelled" }, NOW)).toBe("cancelled");
    expect(itemState({ type: "auction", status: "ended", ends_at: at(-1) }, NOW)).toBe("ended_unsold");
  });
});

describe("showsInShop", () => {
  it("only items buyers can still buy or bid on are in the shop", () => {
    expect(showsInShop({ type: "fixed", status: "active" }, NOW)).toBe(true);
    expect(showsInShop({ type: "auction", status: "active", starts_at: at(1), ends_at: at(5) }, NOW)).toBe(true);
    expect(showsInShop({ type: "fixed", status: "sold" }, NOW)).toBe(false);
    expect(showsInShop({ type: "auction", status: "active", ends_at: at(-1) }, NOW)).toBe(false);
  });
});

describe("saleStep", () => {
  it("a paid sale must be sent by the seller", () => {
    expect(saleStep({ status: "paid" })).toBe("send");
  });
  it("a sent sale waits for the buyer to confirm delivery", () => {
    expect(saleStep({ status: "shipped" })).toBe("awaiting_delivery");
  });
  it("unpaid, delivered and refunded sales need nothing from the seller", () => {
    expect(saleStep({ status: "pending" })).toBe("none");
    expect(saleStep({ status: "delivered" })).toBe("none");
    expect(saleStep({ status: "paid", refunded_at: at(-1) })).toBe("none");
  });
  it("counts only the sales waiting to be sent", () => {
    expect(countToSend([{ status: "paid" }, { status: "shipped" }, { status: "paid", refunded_at: at(-1) }, { status: "paid" }])).toBe(2);
  });
});

describe("parseDashboardTab", () => {
  it("falls back to items for anything unknown", () => {
    expect(parseDashboardTab("sales")).toBe("sales");
    expect(parseDashboardTab("earnings")).toBe("earnings");
    expect(parseDashboardTab("nope")).toBe("items");
    expect(parseDashboardTab(null)).toBe("items");
  });
});
