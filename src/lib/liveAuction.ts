/** Rules for real live auction rooms: when a room is listed, how it stands, and its activity feed. */
import { minNextBid } from "./auctionSchedule";

export interface AuctionTiming {
  status?: string | null;
  starts_at?: string | null;
  ends_at?: string | null;
}

/**
 * scheduled: bidding has not opened. live: bids are accepted.
 * closing: time is up and the winner is being confirmed. sold / unsold: settled.
 */
export type LiveAuctionStage = "scheduled" | "live" | "closing" | "sold" | "unsold";

export const liveAuctionStage = (l: AuctionTiming, now = Date.now()): LiveAuctionStage => {
  if (l.status === "sold") return "sold";
  if (l.status && l.status !== "active") return "unsold";
  if (l.ends_at && new Date(l.ends_at).getTime() <= now) return "closing";
  if (l.starts_at && new Date(l.starts_at).getTime() > now) return "scheduled";
  return "live";
};

/** A room shows on the Live page only while it is open and its auction can still take bids later or now. */
export const isAuctionRoomOpen = (roomStatus: string, listing: AuctionTiming | null | undefined, now = Date.now()) => {
  if (roomStatus !== "live" || !listing) return false;
  const stage = liveAuctionStage(listing, now);
  return stage === "live" || stage === "scheduled";
};

/** One-tap bids: the smallest allowed bid, then 5 and 10 above it. */
export const quickBidAmounts = (startingBid?: number | null, currentBid?: number | null): number[] => {
  const min = minNextBid(startingBid, currentBid);
  return [min, min + 5, min + 10];
};

export type AuctionFeedLine =
  | { id: string; kind: "chat"; userId: string; at: string; text: string }
  | { id: string; kind: "bid"; userId: string; at: string; amount: number };

/** Chat and bids in the order they happened, newest last, capped to the latest lines. */
export const mergeAuctionFeed = (
  chat: { id: string; user_id: string; body: string | null; created_at: string }[],
  bids: { id: string; bidder_id: string; amount: number; created_at: string }[],
  limit = 40,
): AuctionFeedLine[] => {
  const lines: AuctionFeedLine[] = [
    ...chat.filter((c) => !!c.body).map((c) => ({ id: `c-${c.id}`, kind: "chat" as const, userId: c.user_id, at: c.created_at, text: c.body as string })),
    ...bids.map((b) => ({ id: `b-${b.id}`, kind: "bid" as const, userId: b.bidder_id, at: b.created_at, amount: Number(b.amount) })),
  ];
  lines.sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime() || a.id.localeCompare(b.id));
  return lines.slice(-limit);
};
