// Rules for the seller dashboard: how an item's state and a sale's next step are described.
import { auctionPhase } from "@/lib/auctionSchedule";

export type ItemState = "on_sale" | "scheduled" | "live" | "sold" | "ended_unsold" | "cancelled";

interface ItemLike {
  type: "fixed" | "auction";
  status: string;
  starts_at?: string | null;
  ends_at?: string | null;
}

/** Where one of the seller's items stands right now. */
export const itemState = (l: ItemLike, now = Date.now()): ItemState => {
  if (l.status === "sold") return "sold";
  if (l.status === "cancelled") return "cancelled";
  if (l.status !== "active") return "ended_unsold";
  if (l.type === "fixed") return "on_sale";
  const phase = auctionPhase(l, now);
  // An auction past its end time is closed even before it has been settled.
  return phase === "ended" ? "ended_unsold" : phase;
};

export const ITEM_STATE_LABEL: Record<ItemState, string> = {
  on_sale: "On sale",
  scheduled: "Auction not open yet",
  live: "Auction open",
  sold: "Sold",
  ended_unsold: "Ended",
  cancelled: "Cancelled",
};

/** Buyers can find the item in the shop and marketplace. */
export const showsInShop = (l: ItemLike, now = Date.now()): boolean => {
  const s = itemState(l, now);
  return s === "on_sale" || s === "scheduled" || s === "live";
};

export type SaleStep = "send" | "awaiting_delivery" | "none";

interface SaleLike {
  status: string;
  refunded_at?: string | null;
}

/**
 * What the seller has to do next for a sale. The seller sends a paid item;
 * the buyer, not the seller, confirms it arrived.
 */
export const saleStep = (o: SaleLike): SaleStep => {
  if (o.refunded_at) return "none";
  if (o.status === "paid") return "send";
  if (o.status === "shipped") return "awaiting_delivery";
  return "none";
};

export const countToSend = (orders: SaleLike[]): number => orders.filter((o) => saleStep(o) === "send").length;

export type DashboardTab = "items" | "sales" | "earnings";
export const parseDashboardTab = (v: string | null): DashboardTab =>
  v === "sales" || v === "earnings" ? v : "items";
