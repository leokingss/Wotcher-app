import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ChevronLeft, Gavel, Send, Share2, ShieldCheck, Users } from "lucide-react";
import { toast } from "sonner";
import LiveBadge from "@/components/live/LiveBadge";
import LiveCountdown from "@/components/live/LiveCountdown";
import { useAuth } from "@/hooks/useAuth";
import { useLiveAuction, LiveAuctionPerson } from "@/hooks/useLiveAuction";
import { placeBid } from "@/hooks/useListings";
import { useBidderRegistration } from "@/hooks/useBidderRegistration";
import { useDefaultShippingAddress } from "@/hooks/useShippingAddress";
import { minNextBid } from "@/lib/auctionSchedule";
import { quickBidAmounts } from "@/lib/liveAuction";
import { formatItemPrice } from "@/lib/shopFeed";

const FALLBACK_COVER = "https://images.unsplash.com/photo-1493225457124-a3eb161ffa5f?w=900&h=1200&fit=crop";
const avatarOf = (p?: LiveAuctionPerson) =>
  p?.avatar_url ?? `https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(p?.username ?? "member")}`;

const Unavailable = ({ text }: { text: string }) => {
  const navigate = useNavigate();
  return (
    <div className="min-h-screen bg-background flex flex-col items-center justify-center gap-4 p-6">
      <p className="text-muted-foreground" data-testid="auction-room-unavailable">{text}</p>
      <button onClick={() => navigate("/live")} className="action-button action-button-primary">Back to Live</button>
    </div>
  );
};

/** A real live auction: every price, bid and the countdown come from the auction item. */
const LiveAuctionRoom = ({ roomId }: { roomId: string }) => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { room, loading, listing, stage, feed, people, watching, bidderCount, refresh, sendChat, endRoom } = useLiveAuction(roomId);
  const { registration, isApproved: bidderApproved } = useBidderRegistration(user?.id);
  const { address } = useDefaultShippingAddress(user?.id);
  const [chatText, setChatText] = useState("");
  const [customBid, setCustomBid] = useState("");
  const [busy, setBusy] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [feed.length]);

  if (loading) return <div className="fixed inset-0 bg-black z-50" />;
  if (!room || room.status === "ended") return <Unavailable text="This live auction has ended." />;
  if (!listing || !stage) return <Unavailable text="This live auction isn't available." />;

  const isHost = user?.id === room.host_id;
  const host = people[room.host_id];
  const price = listing.current_bid ?? listing.starting_bid ?? 0;
  const minBid = minNextBid(listing.starting_bid, listing.current_bid);
  const topBidder = listing.current_bidder_id ? people[listing.current_bidder_id] : null;
  const iAmTop = !!user && listing.current_bidder_id === user.id;
  const cover = room.image ?? FALLBACK_COVER;

  const bid = async (amount: number) => {
    if (!user) { toast.error("Sign in to bid"); return; }
    if (stage !== "live") { toast.error(stage === "scheduled" ? "Bidding has not opened yet" : "Bidding has closed"); return; }
    if (!bidderApproved) { toast.error("Register as a bidder first"); navigate("/bidder-registration"); return; }
    if (listing.shipping_required && !address) {
      toast.error("Add a delivery address to your Buyer profile first");
      navigate("/buyer");
      return;
    }
    if (isNaN(amount) || amount < minBid) { toast.error(`Bid must be at least ${formatItemPrice(minBid)}`); return; }
    const cap = Number(registration?.approved_cap ?? 0);
    if (cap && amount > cap) { toast.error(`Your bidding cap is ${formatItemPrice(cap)}`); return; }
    setBusy(true);
    const { error } = await placeBid(listing.id, user.id, amount);
    setBusy(false);
    refresh();
    if (error) {
      toast.error(/row-level security/i.test(error.message) ? "You are not approved to bid this amount" : error.message);
      return;
    }
    setCustomBid("");
    toast.success(`Bid placed at ${formatItemPrice(amount)}`);
  };

  const submitChat = async () => {
    const text = chatText.trim();
    if (!text) return;
    setChatText("");
    try { await sendChat(text); } catch { toast.error("Couldn't send your message"); }
  };

  const onShare = async () => {
    const url = `${window.location.origin}/live/${room.id}`;
    try {
      if (navigator.share) await navigator.share({ title: room.title, url });
      else { await navigator.clipboard.writeText(url); toast.success("Link copied"); }
    } catch { /* sharing was dismissed */ }
  };

  const onEnd = async () => {
    try { await endRoom(); toast.success("Live ended. The auction itself keeps running."); navigate("/live"); }
    catch { toast.error("Couldn't end the live"); }
  };

  return (
    <div className="fixed inset-0 bg-black flex justify-center z-50 h-[100dvh] w-screen overflow-hidden">
      <div className="relative w-full h-full max-w-md mx-auto flex flex-col pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
        <div className="absolute inset-0">
          <img src={cover} alt={listing.title} className="w-full h-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-b from-black/50 via-transparent to-black/90" />
        </div>

        <div className="relative z-10 p-3 flex items-center justify-between">
          <button onClick={() => navigate("/live")} aria-label="Back to Live" className="neo-button-icon p-2 bg-background/40 backdrop-blur-sm">
            <ChevronLeft className="w-5 h-5 text-white" />
          </button>
          <div className="flex items-center gap-2">
            <LiveBadge />
            <span data-testid="auction-watching" className="px-2 py-0.5 rounded-md bg-black/50 backdrop-blur-sm text-white text-[11px] font-semibold flex items-center gap-1">
              <Users className="w-3 h-3" /> {watching} watching
            </span>
          </div>
          {isHost ? (
            <button onClick={onEnd} className="px-3 py-1.5 rounded-full bg-destructive text-destructive-foreground text-xs font-bold">End live</button>
          ) : (
            <button onClick={onShare} aria-label="Share" className="neo-button-icon p-2 bg-background/40 backdrop-blur-sm">
              <Share2 className="w-5 h-5 text-white" />
            </button>
          )}
        </div>

        <div className="relative z-10 px-3 flex items-center gap-2">
          <img src={avatarOf(host)} alt="" className="w-10 h-10 rounded-full ring-2 ring-white/70 object-cover" />
          <div className="text-white min-w-0">
            <p className="text-sm font-bold leading-tight truncate">{host?.username ?? "seller"}</p>
            <p className="text-[11px] opacity-80 truncate">{room.title}</p>
          </div>
        </div>

        <div ref={scrollRef} data-testid="auction-feed" className="relative z-10 flex-1 min-h-0 overflow-y-auto px-4 pt-3 pb-2 space-y-1.5 mt-auto">
          {feed.map((line) => {
            const who = people[line.userId];
            const name = who?.username ?? "member";
            return (
              <div key={line.id} className="flex items-start gap-2 animate-fade-in">
                <img src={avatarOf(who)} className="w-6 h-6 rounded-full mt-0.5 object-cover" alt="" />
                <div className="flex-1 min-w-0">
                  {line.kind === "bid" ? (
                    <div className="bg-black/50 backdrop-blur-sm rounded-lg px-2 py-1 inline-flex items-center gap-1.5">
                      <Gavel className="w-3 h-3 text-primary" />
                      <button onClick={() => navigate(`/profile/${name}`)} className="text-xs font-bold text-white hover:underline">{name}</button>
                      <span className="text-xs text-primary font-extrabold tabular-nums">{formatItemPrice(line.amount)}</span>
                    </div>
                  ) : (
                    <p className="text-xs text-white">
                      <button onClick={() => navigate(`/profile/${name}`)} className="font-semibold mr-1 hover:underline">{name}</button>
                      <span className="opacity-90">{line.text}</span>
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className="relative z-20 px-3 pb-3 pt-2 space-y-2 bg-gradient-to-t from-black via-black/80 to-transparent">
          <div className="neo-card rounded-2xl p-2 flex gap-2 items-center justify-between">
            <div className="flex items-center gap-2 min-w-0">
              <img src={cover} alt="" className="w-9 h-9 rounded-lg object-cover shrink-0" />
              <div className="min-w-0 text-left">
                <p className="text-[11px] font-semibold text-foreground truncate">{listing.title}</p>
                <p data-testid="auction-top-bidder" className="text-[10px] text-muted-foreground truncate">
                  {listing.current_bidder_id
                    ? `${stage === "sold" ? "Won by" : "Highest bidder"}: ${iAmTop ? "you" : topBidder?.username ?? "member"}`
                    : "No bids yet"}
                  {bidderCount > 0 ? ` · ${bidderCount} bidder${bidderCount === 1 ? "" : "s"}` : ""}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <div className="flex flex-col items-end">
                <span className="text-[8px] uppercase tracking-wide text-muted-foreground font-semibold leading-none">
                  {listing.current_bid != null ? (stage === "sold" ? "Sold for" : "Current bid") : "Starting bid"}
                </span>
                <p data-testid="auction-price" className="text-sm font-extrabold text-primary leading-none mt-0.5 tabular-nums">{formatItemPrice(price)}</p>
              </div>
              <div data-testid="auction-countdown" className="flex flex-col items-end">
                {stage === "scheduled" && listing.starts_at ? (
                  <>
                    <LiveCountdown endsAt={listing.starts_at} />
                    <span className="text-[8px] uppercase tracking-wide text-muted-foreground font-semibold leading-none mt-0.5">to start</span>
                  </>
                ) : stage === "live" && listing.ends_at ? (
                  <>
                    <LiveCountdown endsAt={listing.ends_at} />
                    <span className="text-[8px] uppercase tracking-wide text-muted-foreground font-semibold leading-none mt-0.5">left</span>
                  </>
                ) : (
                  <span className="text-sm font-bold text-destructive">{stage === "closing" ? "TIME UP" : "ENDED"}</span>
                )}
              </div>
            </div>
          </div>

          {stage === "closing" && (
            <p data-testid="auction-stage-note" className="text-xs text-center text-white/80">Bidding has closed. Confirming the winner…</p>
          )}
          {stage === "sold" && (
            <div data-testid="auction-stage-note" className="text-xs text-center text-white/90 space-y-1.5">
              <p>{iAmTop ? `You won this auction at ${formatItemPrice(price)}.` : `Sold for ${formatItemPrice(price)}.`}</p>
              {iAmTop && (
                <button onClick={() => navigate("/buying?tab=purchases")} className="action-button action-button-primary py-2 text-xs w-full">
                  Go to your purchases
                </button>
              )}
            </div>
          )}
          {stage === "unsold" && (
            <p data-testid="auction-stage-note" className="text-xs text-center text-white/80">This auction ended without a sale.</p>
          )}
          {stage === "scheduled" && !isHost && (
            <p data-testid="auction-stage-note" className="text-xs text-center text-white/80">Bidding opens when the countdown reaches zero.</p>
          )}
          {isHost && (stage === "live" || stage === "scheduled") && (
            <p className="text-xs text-center text-white/80">This is your item. Bids from buyers appear here as they happen.</p>
          )}
          {iAmTop && stage === "live" && (
            <p data-testid="auction-you-lead" className="text-xs font-semibold text-primary text-center">You are the highest bidder</p>
          )}

          {stage === "live" && !isHost && !bidderApproved && (
            <button onClick={() => navigate("/bidder-registration")} className="action-button action-button-primary w-full py-2 text-xs flex items-center justify-center gap-2">
              <ShieldCheck className="w-4 h-4" />
              {registration?.status === "pending" ? "Registration pending review" : "Register to bid"}
            </button>
          )}

          {stage === "live" && !isHost && bidderApproved && (
            <div className="flex gap-1.5">
              {quickBidAmounts(listing.starting_bid, listing.current_bid).map((amount) => (
                <button
                  key={amount}
                  disabled={busy}
                  onClick={() => bid(amount)}
                  aria-label={`Bid ${formatItemPrice(amount)}`}
                  className="flex-1 action-button action-button-primary py-2 text-xs tabular-nums"
                >
                  {formatItemPrice(amount)}
                </button>
              ))}
              <input
                type="number"
                min={minBid}
                step="0.01"
                aria-label="Your bid"
                placeholder="Custom"
                value={customBid}
                onChange={(e) => setCustomBid(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && bid(parseFloat(customBid))}
                className="w-20 neo-card-inset rounded-lg px-2 py-2 bg-transparent outline-none text-xs text-white placeholder:text-white/50"
              />
            </div>
          )}

          <div className="flex items-center gap-2">
            <input
              value={chatText}
              onChange={(e) => setChatText(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && submitChat()}
              aria-label="Message"
              placeholder="Say something…"
              className="flex-1 neo-card-inset rounded-full px-4 py-2 bg-transparent outline-none text-sm text-white placeholder:text-white/50"
            />
            <button onClick={submitChat} aria-label="Send message" className="neo-button-icon p-2.5 rounded-full">
              <Send className="w-4 h-4 text-primary" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default LiveAuctionRoom;
