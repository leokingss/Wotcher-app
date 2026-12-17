// Seller-side money rules. The server (marketplace-checkout and
// my_seller_earnings) applies the same fee; this mirrors it for display.
export const SELLER_FEE_BPS = 1200; // the app keeps 12% of each sale

export const sellerNetCents = (amountCents: number) =>
  amountCents - Math.round((amountCents * SELLER_FEE_BPS) / 10000);

export type EarningStage =
  | "awaiting_payment"
  | "to_ship"
  | "in_transit"
  | "on_hold"
  | "under_review"
  | "case_open"
  | "paid_out"
  | "refunded"
  | "cancelled";

export interface EarningOrder {
  status: string;
  payout_status?: string | null;
  refunded_at?: string | null;
  release_after?: string | null;
  released_at?: string | null;
}

/** Where a sale's money is, from the seller's point of view. */
export function earningStage(o: EarningOrder): EarningStage {
  if (o.refunded_at || o.status === "refunded" || o.payout_status === "refunded") return "refunded";
  if (o.status === "canceled" || o.status === "failed") return "cancelled";
  if (o.payout_status === "released") return "paid_out";
  if (o.status === "pending") return "awaiting_payment";
  if (o.payout_status === "disputed") return "case_open";
  if (o.payout_status === "held") return "under_review";
  if (o.status === "paid") return "to_ship";
  if (o.status === "shipped") return "in_transit";
  return "on_hold";
}

const day = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" }) : null;

export function earningLabel(o: EarningOrder): string {
  switch (earningStage(o)) {
    case "awaiting_payment": return "Waiting for the buyer to pay";
    case "to_ship": return "Paid — send the item and add tracking";
    case "in_transit": return "Sent — waiting for the buyer to confirm delivery";
    case "on_hold": return day(o.release_after) ? `Delivered — paid out from ${day(o.release_after)}` : "Delivered — payout scheduled";
    case "under_review": return "Payout held for review";
    case "case_open": return "Paused — the buyer opened a case";
    case "paid_out": return day(o.released_at) ? `Paid out ${day(o.released_at)}` : "Paid out";
    case "refunded": return "Refunded to the buyer";
    case "cancelled": return "Cancelled";
  }
}

export const formatCents = (cents: number) =>
  `$${(cents / 100).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export type PayoutGroup = "pending" | "history" | "none";

/** Paid sales still on their way to the seller are pending payouts; released ones are history. */
export function payoutGroup(o: EarningOrder): PayoutGroup {
  const stage = earningStage(o);
  if (stage === "paid_out") return "history";
  if (stage === "awaiting_payment" || stage === "refunded" || stage === "cancelled") return "none";
  return "pending";
}
