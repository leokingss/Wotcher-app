import { supabase } from "@/integrations/supabase/client";
import { LISTING_WITH_IMAGE } from "@/hooks/useListings";
import { signMediaDeep } from "@/lib/mediaUrl";
import { bidOutcome, highestBidPerListing, type BidOutcome } from "@/lib/buyerProfile";

export interface ActivityListing {
  id: string;
  seller_id: string;
  title: string;
  type: "fixed" | "auction";
  status: "active" | "sold" | "ended" | "cancelled";
  price: number | null;
  starting_bid: number | null;
  current_bid: number | null;
  current_bidder_id: string | null;
  starts_at: string | null;
  ends_at: string | null;
  image_url: string | null;
}

export const buyerBidsKey = (userId?: string | null) => ["buyer-activity", "bids", userId ?? null];

export const loadActivityListings = async (ids: string[]): Promise<Map<string, ActivityListing>> => {
  if (!ids.length) return new Map();
  const { data, error } = await supabase.from("listings").select(LISTING_WITH_IMAGE).in("id", ids);
  if (error) throw error;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const rows = (await signMediaDeep((data ?? []) as any[])) as any[];
  return new Map(rows.map((r) => [r.id, { ...r, image_url: r.posts?.image_url ?? null } as ActivityListing]));
};

export interface MyBid {
  bid: { id: string; listing_id: string; amount: number; created_at: string };
  listing: ActivityListing;
  outcome: BidOutcome;
}

/** Each auction the member bid on, once, with their highest bid and how it stands for them. */
export const fetchMyBids = async (userId: string): Promise<MyBid[]> => {
  const { data, error } = await supabase
    .from("bids")
    .select("id, listing_id, amount, created_at")
    .eq("bidder_id", userId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(200);
  if (error) throw error;
  const mine = highestBidPerListing((data ?? []).map((b) => ({ ...b, amount: Number(b.amount) })));
  const ids = mine.map((b) => b.listing_id);
  const listings = await loadActivityListings(ids);
  const { data: orders, error: oErr } = ids.length
    ? await supabase.from("marketplace_orders").select("listing_id, paid_at").eq("buyer_id", userId).in("listing_id", ids)
    : { data: [], error: null };
  if (oErr) throw oErr;
  const paid = new Set((orders ?? []).filter((o) => o.paid_at).map((o) => o.listing_id));
  return mine
    .filter((b) => listings.has(b.listing_id))
    .map((b) => {
      const listing = listings.get(b.listing_id)!;
      return { bid: b, listing, outcome: bidOutcome(listing, userId, paid.has(b.listing_id)) };
    });
};
