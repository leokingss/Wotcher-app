// Rules for the buyer dashboard: which auctions still need the buyer, what counts as a purchase,
// what the buyer can do next and which chats are with sellers.
import type { BidOutcome, VerificationState } from "@/lib/buyerProfile";

/** An auction stays on the dashboard while it is open, being settled, or won and waiting for payment. */
export const isActiveAuction = (outcome: BidOutcome): boolean =>
  outcome === "winning" || outcome === "outbid" || outcome === "closing" || outcome === "won_unpaid";

/** Orders the buyer actually paid for; unfinished, failed and cancelled payments are not purchases. */
export const PURCHASE_STATUSES = ["paid", "shipped", "delivered", "refunded"] as const;
export const isPurchase = (status: string): boolean => (PURCHASE_STATUSES as readonly string[]).includes(status);

export type PurchaseStep = "waiting_for_seller" | "confirm_delivery" | "none";

/** The seller sends a paid item; the buyer confirms it arrived. */
export const purchaseStep = (o: { status: string; refunded_at?: string | null }): PurchaseStep => {
  if (o.refunded_at) return "none";
  if (o.status === "paid") return "waiting_for_seller";
  if (o.status === "shipped") return "confirm_delivery";
  return "none";
};

export interface BuyerReadiness {
  /** Buy now needs name, contact and a delivery address. */
  canBuy: boolean;
  /** Bidding also needs approved verification. */
  canBid: boolean;
  /** What is still missing, in the order the buyer should do it. */
  missing: string[];
}

export const buyerReadiness = (input: {
  hasDetails: boolean;
  hasAddress: boolean;
  verification: VerificationState;
}): BuyerReadiness => {
  const missing: string[] = [];
  if (!input.hasDetails) missing.push("Add your name and contact details");
  if (!input.hasAddress) missing.push("Add a delivery address");
  if (input.verification === "pending") missing.push("Verification is waiting for review — needed to bid");
  else if (input.verification !== "approved") missing.push("Get verified to bid on auctions");
  const canBuy = input.hasDetails && input.hasAddress;
  return { canBuy, canBid: canBuy && input.verification === "approved", missing };
};

/** A chat about an item is a buyer chat unless the member is the one selling that item. */
export const isBuyerChat = (sellerId: string | null | undefined, userId: string): boolean => sellerId !== userId;

/** Keeps the newest item mentioned in each chat; expects messages newest first. */
export const latestItemPerChat = <T extends { conversation_id: string }>(messages: T[]): Map<string, T> => {
  const out = new Map<string, T>();
  for (const m of messages) if (!out.has(m.conversation_id)) out.set(m.conversation_id, m);
  return out;
};

export type BuyerDashboardTab = "auctions" | "purchases" | "messages";
export const parseBuyerDashboardTab = (v: string | null): BuyerDashboardTab =>
  v === "purchases" || v === "messages" ? v : "auctions";
