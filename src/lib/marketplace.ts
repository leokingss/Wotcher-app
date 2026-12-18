// Rules for the marketplace page: categories, price ranges and how the address-bar filters are read.

export const MARKET_CATEGORY_IDS = [
  "clothing", "shoes", "watches", "glasses", "jewelry", "paintings", "furniture", "books", "tech", "beauty", "other",
] as const;
export type MarketCategoryId = (typeof MARKET_CATEGORY_IDS)[number];

/** Words in an item's title that suggest its category when the seller hasn't picked one yet. */
export const CATEGORY_KEYWORDS: Record<MarketCategoryId, string[]> = {
  clothing: ["shirt", "tee", "jacket", "coat", "dress", "pants", "jeans", "hoodie", "sweater", "skirt", "suit", "clothing", "apparel"],
  shoes: ["shoe", "sneaker", "boot", "heel", "loafer", "sandal", "trainer", "cleat"],
  watches: ["watch", "rolex", "omega", "timepiece", "chronograph"],
  glasses: ["glasses", "sunglass", "eyewear", "shades"],
  jewelry: ["jewelry", "jewellery", "ring", "necklace", "bracelet", "earring", "pendant", "diamond"],
  paintings: ["painting", "canvas", "portrait", "drawing", "sketch", "watercolor"],
  furniture: ["chair", "table", "sofa", "lamp", "desk", "bed", "shelf", "furniture", "stool"],
  books: ["book", "novel", "magazine", "comic", "manga"],
  tech: ["phone", "laptop", "camera", "tablet", "console", "headphone", "speaker", "gadget", "synth"],
  beauty: ["beauty", "makeup", "perfume", "skincare", "fragrance", "cosmetic"],
  other: [],
};

/** Best guess at a category from the item's title; "other" when nothing fits. */
export const guessCategory = (title: string): MarketCategoryId => {
  const words = title.toLowerCase().split(/[^a-z]+/).filter(Boolean);
  for (const id of MARKET_CATEGORY_IDS) {
    if (CATEGORY_KEYWORDS[id].some((k) => words.some((w) => w === k || w === `${k}s` || w === `${k}es`))) return id;
  }
  return "other";
};

export interface PriceRange { id: string; label: string; min: number | null; max: number | null }

/** Quick price ranges; both ends are included. */
export const PRICE_RANGES: PriceRange[] = [
  { id: "u25", label: "Up to $25", min: null, max: 25 },
  { id: "25-100", label: "$25 – $100", min: 25, max: 100 },
  { id: "100-500", label: "$100 – $500", min: 100, max: 500 },
  { id: "500+", label: "$500+", min: 500, max: null },
];

export const TIME_LEFT_RANGES = [
  { id: "1h", label: "Within 1 hour", hours: 1 },
  { id: "24h", label: "Within 24 hours", hours: 24 },
  { id: "3d", label: "Within 3 days", hours: 72 },
  { id: "7d", label: "Within 7 days", hours: 168 },
] as const;
export type MarketTimeLeft = (typeof TIME_LEFT_RANGES)[number]["id"];

export type MarketType = "all" | "fixed" | "auction";
export type MarketSort = "newest" | "price_asc" | "price_desc";

export interface MarketFilters {
  category: MarketCategoryId | null;
  type: MarketType;
  min: number | null;
  max: number | null;
  timeLeft: MarketTimeLeft | null;
  /** Only the member's own favourites and watched auctions. */
  mine: boolean;
  sort: MarketSort;
}

const amount = (raw: string | null): number | null => {
  if (raw == null || raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : null;
};

/** Reads the filters from the page address; anything unrecognised falls back to "show everything". */
export const parseMarketFilters = (params: URLSearchParams): MarketFilters => {
  const cat = params.get("cat");
  const type = params.get("type");
  const sort = params.get("sort");
  const time = params.get("time");
  let min = amount(params.get("min"));
  let max = amount(params.get("max"));
  if (min != null && max != null && min > max) [min, max] = [max, min];
  const timeLeft = TIME_LEFT_RANGES.some((range) => range.id === time) ? (time as MarketTimeLeft) : null;
  return {
    category: (MARKET_CATEGORY_IDS as readonly string[]).includes(cat ?? "") ? (cat as MarketCategoryId) : null,
    type: timeLeft ? "auction" : type === "fixed" || type === "auction" ? type : "all",
    min,
    max,
    timeLeft,
    mine: params.get("mine") === "1",
    sort: sort === "price_asc" || sort === "price_desc" ? sort : "newest",
  };
};

/** Which quick range, if any, matches the chosen lowest and highest price. */
export const activeRangeId = (min: number | null, max: number | null): string | null =>
  PRICE_RANGES.find((r) => r.min === min && r.max === max)?.id ?? null;

/** Whether an item's price falls inside the chosen range (ends included). */
export const priceInRange = (price: number | null | undefined, min: number | null, max: number | null): boolean => {
  if (min == null && max == null) return true;
  if (price == null) return false;
  return (min == null || price >= min) && (max == null || price <= max);
};

/** The price a buyer sees: the fixed price, or for an auction the current bid, else the starting bid. */
export const itemDisplayPrice = (l: { price?: number | null; current_bid?: number | null; starting_bid?: number | null }): number | null =>
  l.price ?? l.current_bid ?? l.starting_bid ?? null;

export const hasActiveMarketFilters = (f: MarketFilters): boolean =>
  f.category != null || f.type !== "all" || f.min != null || f.max != null || f.timeLeft != null || f.mine;
