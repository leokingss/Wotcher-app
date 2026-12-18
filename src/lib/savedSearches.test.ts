import { describe, expect, it } from "vitest";
import { parseMarketFilters } from "@/lib/marketplace";
import { canSaveSearch, criteriaFromFilters, sameSearch, searchLabel, searchToParams } from "@/lib/savedSearches";

const filters = (q: string) => parseMarketFilters(new URLSearchParams(q));

describe("saved searches", () => {
  it("keeps category, price range and time left, but not sorting or my favourites", () => {
    expect(criteriaFromFilters(filters("cat=watches&min=100&max=500&time=24h&sort=price_asc&mine=1"))).toEqual({
      category: "watches", listing_type: "auction", min_price: 100, max_price: 500, time_left: "24h",
    });
  });

  it("needs at least one chosen filter", () => {
    expect(canSaveSearch(criteriaFromFilters(filters("")))).toBe(false);
    expect(canSaveSearch(criteriaFromFilters(filters("sort=price_asc&mine=1")))).toBe(false);
    expect(canSaveSearch(criteriaFromFilters(filters("cat=books")))).toBe(true);
    expect(canSaveSearch(criteriaFromFilters(filters("max=25")))).toBe(true);
  });

  it("names a search from its filters", () => {
    expect(searchLabel(criteriaFromFilters(filters("cat=watches&min=100&max=500&time=24h")))).toBe("Watches · Auctions · $100 – $500 · Within 24 hours");
    expect(searchLabel(criteriaFromFilters(filters("min=10")))).toBe("From $10");
    expect(searchLabel(criteriaFromFilters(filters("max=25&type=fixed")))).toBe("Buy now · Up to $25");
  });

  it("opens the same filters again from a saved search", () => {
    const saved = criteriaFromFilters(filters("cat=tech&type=auction&min=20&time=3d"));
    const params = new URLSearchParams();
    Object.entries(searchToParams(saved)).forEach(([k, v]) => v != null && params.set(k, v));
    expect(sameSearch(criteriaFromFilters(parseMarketFilters(params)), saved)).toBe(true);
  });

  it("treats different price ranges as different searches", () => {
    expect(sameSearch(criteriaFromFilters(filters("cat=tech&max=25")), criteriaFromFilters(filters("cat=tech&max=100")))).toBe(false);
  });
});
