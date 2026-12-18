/** Rules for when an auction runs and what the next bid must be. */

export type AuctionPhase = "scheduled" | "live" | "ended";
export type AuctionLength = "1d" | "3d" | "7d" | "custom";

/** Smallest raise over the current highest bid. The database enforces the same. */
export const MIN_RAISE = 1;

const LENGTH_MS: Record<Exclude<AuctionLength, "custom">, number> = {
  "1d": 86_400_000,
  "3d": 3 * 86_400_000,
  "7d": 7 * 86_400_000,
};

interface Timed {
  starts_at?: string | null;
  ends_at?: string | null;
  status?: string | null;
}

/** Before the start an auction is scheduled; between start and end it is live. */
export const auctionPhase = (l: Timed, now = Date.now()): AuctionPhase => {
  if (l.status && l.status !== "active") return "ended";
  if (l.ends_at && new Date(l.ends_at).getTime() <= now) return "ended";
  if (l.starts_at && new Date(l.starts_at).getTime() > now) return "scheduled";
  return "live";
};

/** When the phase next changes by the clock: the start, then the end; null once ended. */
export const nextPhaseChange = (l: Timed, now = Date.now()): number | null => {
  const phase = auctionPhase(l, now);
  if (phase === "scheduled") return new Date(l.starts_at as string).getTime();
  if (phase === "live" && l.ends_at) return new Date(l.ends_at).getTime();
  return null;
};

/** The first bid may equal the starting bid; later bids must beat the highest by MIN_RAISE. */
export const minNextBid = (startingBid?: number | null, currentBid?: number | null): number =>
  currentBid != null ? Number(currentBid) + MIN_RAISE : Number(startingBid ?? 0);

export interface AuctionWindowInput {
  startNow: boolean;
  /** Value of a datetime-local field, used when startNow is false. */
  startAt?: string;
  length: AuctionLength;
  /** Value of a datetime-local field, used when length is "custom". */
  customEnd?: string;
}

export type AuctionWindow =
  | { ok: true; startsAt: string | null; endsAt: string }
  | { ok: false; error: string };

/** Turns the seller's choices into start and end times, or says what is wrong. */
export const resolveAuctionWindow = (input: AuctionWindowInput, now = Date.now()): AuctionWindow => {
  let start = now;
  if (!input.startNow) {
    const t = input.startAt ? new Date(input.startAt).getTime() : NaN;
    if (Number.isNaN(t)) return { ok: false, error: "Pick a start date and time" };
    if (t <= now) return { ok: false, error: "The start time must be in the future" };
    start = t;
  }
  let end: number;
  if (input.length === "custom") {
    end = input.customEnd ? new Date(input.customEnd).getTime() : NaN;
    if (Number.isNaN(end)) return { ok: false, error: "Pick an end date and time" };
    if (end <= start) return { ok: false, error: "The auction must end after it starts" };
  } else {
    end = start + LENGTH_MS[input.length];
  }
  return {
    ok: true,
    startsAt: input.startNow ? null : new Date(start).toISOString(),
    endsAt: new Date(end).toISOString(),
  };
};

export const formatAuctionTime = (iso?: string | null): string =>
  iso
    ? new Date(iso).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
    : "";
