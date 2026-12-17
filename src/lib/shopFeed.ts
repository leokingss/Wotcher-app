// Rules for the shop feed: which photos an item shows and how it is paged.

/** Photos kept with a post besides the main one (the database enforces the same cap). */
export const MAX_EXTRA_PHOTOS = 9;
export const SHOP_PAGE_SIZE = 12;

/** The item's photos in order: the main one first, then the extras, without repeats or blanks. */
export const itemPhotos = (main: string | null | undefined, extras: (string | null)[] | null | undefined): string[] => {
  const out: string[] = [];
  [main, ...(extras ?? [])].forEach((u) => {
    if (typeof u === "string" && u.trim() && !out.includes(u)) out.push(u);
  });
  return out;
};

/** Whether "Show more" should be offered: a full page came back, so there may be more. */
export const mayHaveMore = (received: number, pageSize = SHOP_PAGE_SIZE): boolean => received >= pageSize;

export const formatItemPrice = (price: number | null | undefined): string =>
  price == null
    ? "—"
    : new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: Number.isInteger(price) ? 0 : 2 }).format(price);
