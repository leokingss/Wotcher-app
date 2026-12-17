// Rules for chats about an item for sale: what is attached to the message and who may start one.
import { formatItemPrice } from "@/lib/shopFeed";

export interface ListingRef {
  listing_id: string;
  title: string;
  price_label: string;
}

interface ItemLike {
  id: string;
  title: string;
  type: "fixed" | "auction";
  price?: number | null;
  starting_bid?: number | null;
  current_bid?: number | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_TITLE = 120;

/** The price a buyer is asking about, as shown at the time of the message. */
export const itemPriceLabel = (l: ItemLike): string => {
  if (l.type === "fixed") return formatItemPrice(l.price ?? 0);
  return l.current_bid != null
    ? `Current bid ${formatItemPrice(Number(l.current_bid))}`
    : `Starting bid ${formatItemPrice(Number(l.starting_bid ?? 0))}`;
};

/** A snapshot of the item kept with the message, so the chat still makes sense once the item is gone. */
export const buildListingRef = (l: ItemLike): ListingRef => ({
  listing_id: l.id,
  title: l.title.trim().slice(0, MAX_TITLE),
  price_label: itemPriceLabel(l),
});

/** Reads a stored item note; anything malformed is ignored rather than shown. */
export const parseListingRef = (raw: unknown): ListingRef | null => {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.listing_id !== "string" || !UUID.test(r.listing_id)) return null;
  if (typeof r.title !== "string" || !r.title.trim()) return null;
  return {
    listing_id: r.listing_id,
    title: r.title.slice(0, MAX_TITLE),
    price_label: typeof r.price_label === "string" ? r.price_label.slice(0, 60) : "",
  };
};

/** A signed-in member can message anyone about an item except themselves. */
export const canMessageAbout = (userId: string | null | undefined, otherUserId: string | null | undefined): boolean =>
  !!userId && !!otherUserId && userId !== otherUserId;

/** An item can be attached to a chat only when one of the two people in it is selling it. */
export const itemBelongsInChat = (sellerId: string, meId: string | null | undefined, otherId: string | null | undefined): boolean =>
  !!meId && !!otherId && (sellerId === meId || sellerId === otherId);

export const itemChatPath = (conversationId: string, listingId?: string | null): string =>
  listingId && UUID.test(listingId) ? `/messages/${conversationId}?item=${listingId}` : `/messages/${conversationId}`;
