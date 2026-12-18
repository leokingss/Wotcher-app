import { describe, expect, it } from "vitest";
import {
  activeRangeId, guessCategory, hasActiveMarketFilters, itemDisplayPrice, parseMarketFilters, priceInRange,
} from "./marketplace";

const parse = (q: string) => parseMarketFilters(new URLSearchParams(q));

describe("marketplace filters", () => {
  it("shows everything when no filter is chosen", () => {
    const f = parse("");
    expect(f).toEqual({ category: null, type: "all", min: null, max: null, timeLeft: null, mine: false, sort: "newest" });
    expect(hasActiveMarketFilters(f)).toBe(false);
  });
  it("reads a category, a price range and a kind of sale", () => {
    const f = parse("cat=watches&min=25&max=100&type=auction&sort=price_asc");
    expect(f).toEqual({ category: "watches", type: "auction", min: 25, max: 100, timeLeft: null, mine: false, sort: "price_asc" });
    expect(hasActiveMarketFilters(f)).toBe(true);
  });
  it("ignores values it does not know", () => {
    expect(parse("cat=cars&min=-5&max=abc&type=rent&sort=random")).toEqual(
      { category: null, type: "all", min: null, max: null, timeLeft: null, mine: false, sort: "newest" },
    );
  });
  it("reads a time-left filter and shows auctions only", () => {
    const f = parse("time=24h");
    expect(f.timeLeft).toBe("24h");
    expect(f.type).toBe("auction");
    expect(hasActiveMarketFilters(f)).toBe(true);
  });
  it("ignores an unknown time-left filter", () => {
    expect(parse("type=auction&time=weekend").timeLeft).toBeNull();
  });
  it("swaps a lowest price that is above the highest", () => {
    const f = parse("min=200&max=50");
    expect([f.min, f.max]).toEqual([50, 200]);
  });
  it("includes both ends of a price range", () => {
    expect(priceInRange(25, 25, 100)).toBe(true);
    expect(priceInRange(100, 25, 100)).toBe(true);
    expect(priceInRange(100.01, 25, 100)).toBe(false);
    expect(priceInRange(24.99, 25, null)).toBe(false);
    expect(priceInRange(10, null, 25)).toBe(true);
    expect(priceInRange(null, 25, null)).toBe(false);
    expect(priceInRange(null, null, null)).toBe(true);
  });
  it("recognises the quick ranges", () => {
    expect(activeRangeId(null, 25)).toBe("u25");
    expect(activeRangeId(500, null)).toBe("500+");
    expect(activeRangeId(30, 60)).toBeNull();
  });
  it("prices an auction by its current bid, else its starting bid", () => {
    expect(itemDisplayPrice({ price: 19.5 })).toBe(19.5);
    expect(itemDisplayPrice({ price: null, current_bid: 80, starting_bid: 40 })).toBe(80);
    expect(itemDisplayPrice({ price: null, current_bid: null, starting_bid: 40 })).toBe(40);
  });
  it("suggests a category from the item title", () => {
    expect(guessCategory("Vintage Rolex watch")).toBe("watches");
    expect(guessCategory("Portrait painting")).toBe("paintings");
    expect(guessCategory("Leather boots")).toBe("shoes");
    expect(guessCategory("Spring collection")).toBe("other");
    expect(guessCategory("Mystery box")).toBe("other");
  });

  it("reads the favourites and watched filter from the address", () => {
    expect(parse("mine=1").mine).toBe(true);
    expect(parse("mine=yes").mine).toBe(false);
    expect(hasActiveMarketFilters(parse("mine=1"))).toBe(true);
  });
});
