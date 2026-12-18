import { ShoppingBag, Gavel, Tag } from "lucide-react";
import { Listing } from "@/hooks/useListings";
import { useAuth } from "@/hooks/useAuth";
import TimeLeft from "./TimeLeft";
import { useAuctionPhase } from "@/hooks/useAuctionPhase";
import VibeTrackBar from "./music/VibeTrackBar";
import SocialProofBar from "./social/SocialProofBar";
import GroupBuyCard from "./social/GroupBuyCard";
import { useGroupBuys } from "@/hooks/useGroupBuys";

interface Props {
  listing: Listing;
  onOpen: () => void;
}

const formatPrice = (n?: number | null) =>
  n == null ? "—" : new Intl.NumberFormat(undefined, { style: "currency", currency: "USD" }).format(n);

const ListingBar = ({ listing, onOpen }: Props) => {
  const { user } = useAuth();
  const { groupBuys, byListing } = useGroupBuys();
  const isAuction = listing.type === "auction";
  const price = isAuction
    ? listing.current_bid ?? listing.starting_bid
    : listing.price;
  const isSeller = user?.id === listing.seller_id;
  const phase = useAuctionPhase(listing);

  // Select a group buy: explicit match wins, else for fixed-price listings deterministically
  // attach one of the seeded open group buys so the feature is visible.
  const matched = byListing(listing.id);
  const fallback = !isAuction
    ? groupBuys.filter((g) => g.status === "open" && !g.listingId)[
        Math.abs(listing.id.split("").reduce((a, c) => a + c.charCodeAt(0), 0)) % Math.max(1, groupBuys.length)
      ]
    : undefined;
  const groupBuy = matched ?? fallback;

  return (
    <div className="mt-3 mx-4 space-y-2">
      <div className="neo-card-inset rounded-2xl p-3 flex items-center gap-3">
        <div className="neo-button-icon w-10 h-10 flex items-center justify-center shrink-0">
          {isAuction ? <Gavel className="w-5 h-5 text-primary" /> : <Tag className="w-5 h-5 text-primary" />}
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-[11px] uppercase tracking-wide text-muted-foreground font-semibold">
            {isAuction ? (listing.current_bid ? "Current bid" : "Starting bid") : "Buy now"}
          </p>
          <div className="flex items-baseline gap-2">
            <span className="text-lg font-bold">{formatPrice(price)}</span>
            {isAuction && listing.ends_at && (
              <span className="text-xs"><TimeLeft endsAt={listing.ends_at} startsAt={listing.starts_at} /></span>
            )}
          </div>
        </div>
        <button
          onClick={onOpen}
          className="action-button action-button-primary flex items-center gap-1.5 shrink-0"
        >
          <ShoppingBag className="w-4 h-4" />
          {isAuction ? (phase === "scheduled" ? "View" : "Bid now") : "Buy now"}
        </button>
      </div>
      <SocialProofBar listingId={listing.id} isAuction={isAuction} />
      {groupBuy && <GroupBuyCard groupBuyId={groupBuy.id} />}
      <VibeTrackBar listingId={listing.id} isSeller={isSeller} />
    </div>
  );
};

export default ListingBar;
