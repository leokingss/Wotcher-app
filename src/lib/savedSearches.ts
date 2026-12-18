// Rules for saved Marketplace searches: what can be saved, how one is named and how it maps to the page address.
import { MarketCategoryId, MarketFilters, MarketTimeLeft, MarketType, PRICE_RANGES, TIME_LEFT_RANGES } from "@/lib/marketplace";

/** How many searches a member can keep (also enforced in the database). */
export const SAVED_SEARCH_LIMIT = 20;
/** The "Ending soon" section shows auctions closing within this many hours. */
export const ENDING_SOON_HOURS = 24;
export const ENDING_SOON_LIMIT = 10;

export interface SavedSearchCriteria {
  category: MarketCategoryId | null;
  listing_type: MarketType;
  min_price: number | null;
  max_price: number | null;
  time_left: MarketTimeLeft | null;
}

export interface SavedSearch extends SavedSearchCriteria {
  id: string;
  alerts_enabled: boolean;
  created_at: string;
}

/** The part of the current filters that a saved search keeps; sorting and "my favourites" are not part of it. */
export const criteriaFromFilters = (f: MarketFilters): SavedSearchCriteria => ({
  category: f.category,
  listing_type: f.timeLeft ? "auction" : f.type,
  min_price: f.min,
  max_price: f.max,
  time_left: f.timeLeft,
});

/** A search needs at least one of category, kind of sale, price or time left. */
export const canSaveSearch = (c: SavedSearchCriteria): boolean =>
  c.category != null || c.listing_type !== "all" || c.min_price != null || c.max_price != null || c.time_left != null;

export const sameSearch = (a: SavedSearchCriteria, b: SavedSearchCriteria): boolean =>
  a.category === b.category && a.listing_type === b.listing_type &&
  (a.min_price ?? null) === (b.min_price ?? null) && (a.max_price ?? null) === (b.max_price ?? null) &&
  (a.time_left ?? null) === (b.time_left ?? null);

const money = (n: number) => `$${Number.isInteger(n) ? n : n.toFixed(2)}`;

const priceLabel = (min: number | null, max: number | null): string | null => {
  if (min == null && max == null) return null;
  const quick = PRICE_RANGES.find((r) => r.min === min && r.max === max);
  if (quick) return quick.label;
  if (min == null) return `Up to ${money(max!)}`;
  if (max == null) return `From ${money(min)}`;
  return `${money(min)} – ${money(max)}`;
};

/** A short name for a search, e.g. "Watches · Auctions · $100 – $500 · Within 24 hours". */
export const searchLabel = (c: SavedSearchCriteria): string => {
  const parts: string[] = [];
  if (c.category) parts.push(c.category.charAt(0).toUpperCase() + c.category.slice(1));
  if (c.listing_type === "fixed") parts.push("Buy now");
  if (c.listing_type === "auction") parts.push("Auctions");
  const price = priceLabel(c.min_price, c.max_price);
  if (price) parts.push(price);
  const time = TIME_LEFT_RANGES.find((r) => r.id === c.time_left);
  if (time) parts.push(time.label);
  return parts.length ? parts.join(" · ") : "Everything";
};

/** The Marketplace address values that show this search again. */
export const searchToParams = (c: SavedSearchCriteria): Record<string, string | null> => ({
  cat: c.category,
  type: c.listing_type === "all" ? null : c.listing_type,
  min: c.min_price?.toString() ?? null,
  max: c.max_price?.toString() ?? null,
  time: c.time_left,
  mine: null,
});

/** Wording for a notification created by a saved search. */
export const SAVED_SEARCH_NOTIFICATION_TEXT = "listed an item that matches your saved search";

/** Where tapping a saved-search notification goes: the Marketplace with that item open. */
export const savedSearchItemPath = (listingId: string) => `/marketplace?item=${listingId}`;
