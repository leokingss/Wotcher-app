import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ChevronRight, Circle, Gavel, Loader2, MessageCircle, Package, ShoppingCart, Tag } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useBuyerProfile } from "@/hooks/useBuyerProfile";
import { useBidderRegistration } from "@/hooks/useBidderRegistration";
import { useDefaultShippingAddress } from "@/hooks/useShippingAddress";
import { useInbox } from "@/hooks/useInbox";
import { buyerBidsKey, fetchMyBids, loadActivityListings } from "@/hooks/useBuyerActivity";
import { BID_OUTCOME_LABEL, ORDER_STATUS_LABEL, verificationState, type BidOutcome } from "@/lib/buyerProfile";
import {
  buyerReadiness, isActiveAuction, isBuyerChat, latestItemPerChat, parseBuyerDashboardTab, purchaseStep,
  PURCHASE_STATUSES, type BuyerDashboardTab,
} from "@/lib/buyerDashboard";
import { parseListingRef } from "@/lib/itemChat";
import { formatItemPrice } from "@/lib/shopFeed";
import { formatCents } from "@/lib/sellerEarnings";
import { formatRelative } from "@/lib/time";
import ListingDialog from "@/components/ListingDialog";
import MessageAboutItemButton from "@/components/MessageAboutItemButton";
import TimeLeft from "@/components/TimeLeft";

const PAGE = 50;
const TABS: { id: BuyerDashboardTab; label: string; icon: typeof Tag }[] = [
  { id: "auctions", label: "Active auctions", icon: Gavel },
  { id: "purchases", label: "Purchases", icon: Package },
  { id: "messages", label: "Messages", icon: MessageCircle },
];

const OUTCOME_TONE: Partial<Record<BidOutcome, string>> = {
  winning: "text-primary",
  won_unpaid: "text-primary",
  outbid: "text-destructive",
  closing: "text-muted-foreground",
};

const loading = <p className="text-sm text-muted-foreground flex items-center gap-2 py-4"><Loader2 className="w-4 h-4 animate-spin" /> Loading…</p>;

const Thumb = ({ src }: { src: string | null }) =>
  src
    ? <img src={src} alt="" className="w-14 h-14 rounded-2xl object-cover shrink-0" loading="lazy" />
    : <span className="w-14 h-14 rounded-2xl neo-card-inset flex items-center justify-center shrink-0"><Tag className="w-5 h-5 text-muted-foreground" /></span>;

const BuyerDashboard = () => {
  const { user } = useAuth();
  const uid = user?.id;
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const tab = parseBuyerDashboardTab(params.get("tab"));
  const setTab = (t: BuyerDashboardTab) =>
    setParams((prev) => { const n = new URLSearchParams(prev); n.set("tab", t); return n; }, { replace: true });
  const [openId, setOpenId] = useState<string | null>(null);

  const { profile, loading: profileLoading } = useBuyerProfile(uid);
  const { registration, loading: regLoading } = useBidderRegistration(uid);
  const { address, loading: addrLoading } = useDefaultShippingAddress(uid);
  const inbox = useInbox();

  const bidsQuery = useQuery({
    queryKey: buyerBidsKey(uid),
    enabled: !!uid,
    queryFn: () => fetchMyBids(uid!),
  });

  const purchasesQuery = useQuery({
    queryKey: ["buyer-dashboard", "purchases", uid],
    enabled: !!uid,
    queryFn: async () => {
      const { data, error, count } = await supabase
        .from("marketplace_orders")
        .select("id, listing_id, seller_id, amount_cents, status, created_at, refunded_at, carrier, tracking_number", { count: "exact" })
        .eq("buyer_id", uid!)
        .in("status", [...PURCHASE_STATUSES])
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(PAGE);
      if (error) throw error;
      const orders = data ?? [];
      const sellerIds = [...new Set(orders.map((o) => o.seller_id))];
      const [listings, sellers] = await Promise.all([
        loadActivityListings([...new Set(orders.map((o) => o.listing_id))]),
        sellerIds.length
          ? supabase.from("profile_directory").select("id, username").in("id", sellerIds)
          : Promise.resolve({ data: [] as { id: string; username: string }[], error: null }),
      ]);
      if (sellers.error) throw sellers.error;
      const names = new Map((sellers.data ?? []).map((p) => [p.id, p.username]));
      return {
        total: count ?? orders.length,
        rows: orders.map((o) => ({ order: o, listing: listings.get(o.listing_id) ?? null, seller: names.get(o.seller_id) ?? null })),
      };
    },
  });

  // Chats in which an item someone else is selling was attached.
  const chatsQuery = useQuery({
    queryKey: ["buyer-dashboard", "item-chats", uid],
    enabled: !!uid,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("messages")
        .select("id, conversation_id, listing_ref, created_at")
        .not("listing_ref", "is", null)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(200);
      if (error) throw error;
      const withRef = (data ?? [])
        .map((m) => ({ conversation_id: m.conversation_id, ref: parseListingRef(m.listing_ref) }))
        .filter((m): m is { conversation_id: string; ref: NonNullable<ReturnType<typeof parseListingRef>> } => !!m.ref);
      const ids = [...new Set(withRef.map((m) => m.ref.listing_id))];
      const { data: owners, error: lErr } = ids.length
        ? await supabase.from("listings").select("id, seller_id").in("id", ids)
        : { data: [], error: null };
      if (lErr) throw lErr;
      const sellerOf = new Map((owners ?? []).map((l) => [l.id, l.seller_id]));
      return latestItemPerChat(withRef.filter((m) => isBuyerChat(sellerOf.get(m.ref.listing_id), uid!)));
    },
  });

  // New bids on the member's auctions and new messages show up without a reload.
  useEffect(() => {
    if (!uid) return;
    const channel = supabase
      .channel(`buyer-dashboard-${uid}-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "bids" }, () => {
        queryClient.invalidateQueries({ queryKey: buyerBidsKey(uid) });
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, () => {
        queryClient.invalidateQueries({ queryKey: ["buyer-dashboard", "item-chats", uid] });
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [uid, queryClient]);

  const auctions = (bidsQuery.data ?? []).filter((b) => isActiveAuction(b.outcome));
  const chats = inbox.items.filter((it) => chatsQuery.data?.has(it.conversation_id));
  const unread = chats.reduce((n, c) => n + c.unread_count, 0);

  const verification = verificationState(registration);
  const profileReady = !profileLoading && !regLoading && !addrLoading;
  const ready = buyerReadiness({ hasDetails: !!profile, hasAddress: !!address, verification });
  const checks = [
    { label: "Name and contact", done: !!profile },
    { label: "Delivery address", done: !!address },
    { label: "Verified to bid", done: verification === "approved" },
  ];

  return (
    <div className="min-h-screen bg-background text-foreground p-4 sm:p-6 max-w-2xl mx-auto pb-28 space-y-4">
      <header data-tour="buyer-dashboard">
        <h1 className="text-2xl font-bold mb-1 flex items-center gap-2"><ShoppingCart className="w-6 h-6 text-primary" /> Buyer dashboard</h1>
        <p className="text-muted-foreground text-sm">Follow the auctions you're bidding on, what you've bought and your chats with sellers.</p>
      </header>

      <Link to="/buyer" className="neo-card rounded-3xl p-4 flex items-center gap-3" data-testid="buyer-profile-card">
        <div className="flex-1 min-w-0">
          <p className="font-semibold text-sm">Buyer profile</p>
          {!profileReady ? (
            <p className="text-xs text-muted-foreground">Loading…</p>
          ) : (
            <>
              <ul className="flex flex-wrap gap-x-4 gap-y-1 mt-1">
                {checks.map((c) => (
                  <li key={c.label} className="flex items-center gap-1 text-xs" data-testid="buyer-check" data-done={c.done}>
                    {c.done ? <CheckCircle2 className="w-3.5 h-3.5 text-primary" /> : <Circle className="w-3.5 h-3.5 text-muted-foreground" />}
                    <span className={c.done ? "" : "text-muted-foreground"}>{c.label}</span>
                  </li>
                ))}
              </ul>
              <p className="text-xs text-muted-foreground mt-1" data-testid="buyer-next-step">
                {ready.missing[0] ?? "You're ready to buy and to bid."}
              </p>
            </>
          )}
        </div>
        <ChevronRight className="w-5 h-5 text-primary shrink-0" />
      </Link>

      <div className="grid grid-cols-3 gap-3">
        <Stat label="Auctions you're in" value={bidsQuery.isSuccess ? String(auctions.length) : "—"} testId="stat-auctions" />
        <Stat label="Purchases" value={purchasesQuery.isSuccess ? String(purchasesQuery.data.total) : "—"} testId="stat-purchases" />
        <Stat label="Unread from sellers" value={chatsQuery.isSuccess && !inbox.loading ? String(unread) : "—"} testId="stat-unread" highlight={unread > 0} />
      </div>

      <div className="flex gap-2 flex-wrap" role="tablist" aria-label="Buyer dashboard">
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
            className={`flex items-center gap-1.5 px-4 py-2 rounded-full text-sm font-medium transition ${tab === t.id ? "neo-button-icon-active text-primary" : "neo-button text-muted-foreground"}`}>
            <t.icon className="w-4 h-4" /> {t.label}
          </button>
        ))}
      </div>

      {tab === "auctions" && (
        <section className="neo-card rounded-3xl p-5" data-testid="buyer-auctions">
          {bidsQuery.isLoading ? loading : bidsQuery.isError ? (
            <Failed retry={() => bidsQuery.refetch()} />
          ) : auctions.length === 0 ? (
            <p className="text-sm text-muted-foreground py-4" data-testid="buyer-empty">
              You're not bidding on anything right now. Auctions you bid on appear here until they end.
            </p>
          ) : (
            <ul className="divide-y divide-border/40">
              {auctions.map(({ bid, listing, outcome }) => (
                <li key={bid.id} data-testid="buyer-auction">
                  <button onClick={() => setOpenId(listing.id)} className="w-full flex items-center gap-3 text-left py-3" aria-label={`Open ${listing.title}`}>
                    <Thumb src={listing.image_url} />
                    <div className="flex-1 min-w-0">
                      <p className="font-medium truncate">{listing.title}</p>
                      <p className="text-xs text-muted-foreground" data-testid="buyer-auction-bids">
                        Your bid {formatItemPrice(bid.amount)}
                        {listing.current_bid != null && ` · highest ${formatItemPrice(Number(listing.current_bid))}`}
                      </p>
                      <p className={`text-xs font-semibold ${OUTCOME_TONE[outcome] ?? ""}`} data-testid="buyer-auction-outcome">
                        {BID_OUTCOME_LABEL[outcome]}
                        {(outcome === "winning" || outcome === "outbid") && listing.ends_at && (
                          <span className="font-normal text-muted-foreground"> · <TimeLeft endsAt={listing.ends_at} startsAt={listing.starts_at} /></span>
                        )}
                      </p>
                    </div>
                    <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap gap-x-5 gap-y-1 pt-3">
            <Link to="/marketplace?type=auction" className="text-sm text-primary font-semibold">Find auctions in the marketplace</Link>
            <Link to="/buyer?tab=bids" className="text-sm text-primary font-semibold">All your bids, ended ones included</Link>
          </div>
        </section>
      )}

      {tab === "purchases" && (
        <section className="neo-card rounded-3xl p-5" data-testid="buyer-purchases">
          {purchasesQuery.isLoading ? loading : purchasesQuery.isError ? (
            <Failed retry={() => purchasesQuery.refetch()} />
          ) : purchasesQuery.data!.rows.length === 0 ? (
            <p className="text-sm text-muted-foreground py-4" data-testid="buyer-empty">You haven't bought anything yet. Items you pay for appear here.</p>
          ) : (
            <>
              <ul className="divide-y divide-border/40">
                {purchasesQuery.data!.rows.map(({ order, listing, seller }) => {
                  const step = purchaseStep(order);
                  return (
                    <li key={order.id} className="py-3 flex items-center gap-3" data-testid="buyer-purchase">
                      <Thumb src={listing?.image_url ?? null} />
                      <div className="flex-1 min-w-0">
                        <p className="font-medium truncate">{listing?.title ?? "Item"}</p>
                        <p className="text-xs text-muted-foreground">
                          {seller ? `@${seller} · ` : ""}{formatCents(order.amount_cents)} · {new Date(order.created_at).toLocaleDateString()}
                        </p>
                        <p className="text-xs font-semibold" data-testid="buyer-purchase-status">
                          {order.refunded_at ? ORDER_STATUS_LABEL.refunded : ORDER_STATUS_LABEL[order.status] ?? order.status}
                        </p>
                        {order.tracking_number && (
                          <p className="text-xs text-muted-foreground">{order.carrier ?? "Tracking"}: {order.tracking_number}</p>
                        )}
                        {step === "confirm_delivery" && (
                          <Link to="/orders" className="text-xs text-primary font-semibold" data-testid="buyer-confirm-link">Confirm when it arrives</Link>
                        )}
                      </div>
                      <MessageAboutItemButton otherUserId={order.seller_id} listingId={order.listing_id} label="Message"
                        className="neo-button rounded-full px-3 py-1.5 text-xs flex items-center gap-1.5 shrink-0" />
                    </li>
                  );
                })}
              </ul>
              {purchasesQuery.data!.total > purchasesQuery.data!.rows.length && (
                <p className="text-xs text-muted-foreground pt-2">Showing your {purchasesQuery.data!.rows.length} newest of {purchasesQuery.data!.total} purchases.</p>
              )}
            </>
          )}
          <Link to="/orders" className="block text-sm text-primary font-semibold pt-3">Track orders, confirm delivery and report a problem</Link>
        </section>
      )}

      {tab === "messages" && (
        <section className="neo-card rounded-3xl p-5" data-testid="buyer-messages">
          {chatsQuery.isLoading || inbox.loading ? loading : chatsQuery.isError ? (
            <Failed retry={() => chatsQuery.refetch()} />
          ) : chats.length === 0 ? (
            <p className="text-sm text-muted-foreground py-4" data-testid="buyer-empty">
              No chats with sellers yet. Tap Message seller on any item to ask about it.
            </p>
          ) : (
            <ul className="divide-y divide-border/40">
              {chats.map((c) => {
                const ref = chatsQuery.data!.get(c.conversation_id)!.ref;
                return (
                  <li key={c.conversation_id} data-testid="buyer-chat">
                    <Link to={`/messages/${c.conversation_id}`} className="flex items-center gap-3 py-3">
                      <div className="neo-button-icon p-0.5 shrink-0">
                        <img src={c.other?.avatar_url || `https://api.dicebear.com/7.x/initials/svg?seed=${c.other?.username}`}
                          alt="" className="w-11 h-11 rounded-full object-cover" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="font-semibold text-sm truncate">{c.other?.display_name || c.other?.username || "Seller"}</span>
                          <span className="text-xs text-muted-foreground shrink-0">{formatRelative(c.last_message_at)}</span>
                        </div>
                        <p className="text-xs text-muted-foreground truncate" data-testid="buyer-chat-item">
                          About {ref.title}{ref.price_label ? ` · ${ref.price_label}` : ""}
                        </p>
                        <p className={`text-xs truncate ${c.unread ? "text-foreground font-medium" : "text-muted-foreground"}`}>
                          {c.last_message?.body || (c.last_message ? "Sent an attachment" : "No messages yet")}
                        </p>
                      </div>
                      {c.unread_count > 0 && (
                        <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-primary text-primary-foreground text-[11px] font-semibold flex items-center justify-center shrink-0">
                          {c.unread_count > 99 ? "99+" : c.unread_count}
                        </span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
          <Link to="/messages" className="block text-sm text-primary font-semibold pt-3">All your messages</Link>
        </section>
      )}

      <ListingDialog open={!!openId} onOpenChange={(o) => !o && setOpenId(null)} listingId={openId} />
    </div>
  );
};

const Stat = ({ label, value, testId, highlight }: { label: string; value: string; testId: string; highlight?: boolean }) => (
  <div className="neo-card-inset rounded-xl p-3">
    <p className={`text-lg font-bold tabular-nums ${highlight ? "text-primary" : ""}`} data-testid={testId}>{value}</p>
    <p className="text-[11px] text-muted-foreground leading-tight">{label}</p>
  </div>
);

const Failed = ({ retry }: { retry: () => void }) => (
  <p className="text-sm text-muted-foreground py-4">
    This couldn't be loaded. <button className="text-primary font-semibold" onClick={retry}>Try again</button>
  </p>
);

export default BuyerDashboard;
