import { z } from "zod";

/** Name and contact a member registers with before buying. */
export const buyerDetailsSchema = z.object({
  full_name: z.string().trim().min(2, "Enter your full name").max(100, "Name is too long"),
  email: z.string().trim().email("Enter a valid email address").max(255, "Email is too long"),
  phone: z
    .string()
    .trim()
    .min(6, "Enter a phone number")
    .max(30, "Phone number is too long")
    .regex(/^\+?[0-9 ()\-.]+$/, "Phone can only contain digits, spaces and + ( ) - ."),
});
export type BuyerDetails = z.infer<typeof buyerDetailsSchema>;

export type VerificationState = "none" | "pending" | "approved" | "rejected" | "revoked" | "expired";

interface RegistrationLike {
  status: "pending" | "approved" | "rejected" | "revoked";
  approved_cap: number | null;
  expires_at: string | null;
}

/** Where a member's verification stands. Approval lapses once it expires. */
export const verificationState = (
  reg: RegistrationLike | null | undefined,
  now: Date = new Date(),
): VerificationState => {
  if (!reg) return "none";
  if (reg.status !== "approved") return reg.status;
  if (!reg.approved_cap) return "pending";
  if (reg.expires_at && new Date(reg.expires_at).getTime() <= now.getTime()) return "expired";
  return "approved";
};

export const VERIFICATION_COPY: Record<VerificationState, { label: string; detail: string; action: string | null }> = {
  none: {
    label: "Not submitted",
    detail: "Send your ID, proof of address and proof of funds to bid on auctions.",
    action: "Submit verification",
  },
  pending: {
    label: "Waiting for review",
    detail: "Our team is checking your documents. You can bid once you're approved.",
    action: null,
  },
  approved: {
    label: "Approved",
    detail: "You can bid on auctions up to your spending limit.",
    action: "Ask for a higher limit",
  },
  rejected: {
    label: "Not approved",
    detail: "Your documents weren't accepted. You can send them again.",
    action: "Submit again",
  },
  revoked: {
    label: "Approval withdrawn",
    detail: "Your approval was withdrawn. You can send your documents again for review.",
    action: "Submit again",
  },
  expired: {
    label: "Approval expired",
    detail: "Approval lasts 12 months. Send your documents again to keep bidding.",
    action: "Submit again",
  },
};

export type BidOutcome = "winning" | "outbid" | "closing" | "won_unpaid" | "won_paid" | "lost";

interface BidListingLike {
  status: "active" | "sold" | "ended" | "cancelled";
  current_bidder_id: string | null;
  ends_at: string | null;
}

/** How one of the member's auctions stands for them. */
export const bidOutcome = (
  listing: BidListingLike,
  userId: string,
  paid: boolean,
  now: Date = new Date(),
): BidOutcome => {
  const top = listing.current_bidder_id === userId;
  if (listing.status === "sold") return top ? (paid ? "won_paid" : "won_unpaid") : "lost";
  if (listing.status !== "active") return "lost";
  const over = !!listing.ends_at && new Date(listing.ends_at).getTime() <= now.getTime();
  if (over) return top ? "closing" : "lost";
  return top ? "winning" : "outbid";
};

export const BID_OUTCOME_LABEL: Record<BidOutcome, string> = {
  winning: "Highest bidder",
  outbid: "Outbid",
  closing: "Ended — confirming result",
  won_unpaid: "Won — payment due",
  won_paid: "Won — paid",
  lost: "Not won",
};

/** Keeps each auction once, with the member's highest bid on it. */
export const highestBidPerListing = <T extends { listing_id: string; amount: number }>(bids: T[]): T[] => {
  const best = new Map<string, T>();
  for (const b of bids) {
    const cur = best.get(b.listing_id);
    if (!cur || Number(b.amount) > Number(cur.amount)) best.set(b.listing_id, b);
  }
  return Array.from(best.values());
};

export const ORDER_STATUS_LABEL: Record<string, string> = {
  pending: "Payment not finished",
  paid: "Paid — waiting to be sent",
  shipped: "On its way",
  delivered: "Delivered",
  failed: "Payment failed",
  refunded: "Refunded",
  canceled: "Cancelled",
};

export const BUYER_DETAILS_NEEDED_MESSAGE = "Add your name and contact details to your buyer profile first";
