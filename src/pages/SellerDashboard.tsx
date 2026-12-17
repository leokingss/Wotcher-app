import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, ChevronDown, Gavel, Loader2, Package, Plus, Store, Tag, Truck, Wallet } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { LISTING_WITH_IMAGE, type Listing } from "@/hooks/useListings";
import { signMediaDeep } from "@/lib/mediaUrl";
import { formatItemPrice } from "@/lib/shopFeed";
import { earningLabel, formatCents } from "@/lib/sellerEarnings";
import { ITEM_STATE_LABEL, itemState, parseDashboardTab, saleStep, showsInShop, type DashboardTab } from "@/lib/sellerDashboard";
import { formatAuctionTime } from "@/lib/auctionSchedule";
import { useSellerAccess } from "@/hooks/useSellerAccess";
import { SELLER_VERIFICATION_COPY, sellerVerificationState } from "@/lib/sellerVerification";
import { SellerEarnings } from "@/components/payouts/SellerEarnings";
import { ShipDialog, type Order } from "@/pages/Orders";
import UploadDialog from "@/components/UploadDialog";
import ListingDialog from "@/components/ListingDialog";
import TimeLeft from "@/components/TimeLeft";

const PAGE = 50;
const TABS: { id: DashboardTab; label: string; icon: typeof Tag }[] = [
  { id: "items", label: "My items", icon: Tag },
  { id: "sales", label: "Sales", icon: Package },
  { id: "earnings", label: "Earnings", icon: Wallet },
];

const loading = <p className="text-sm text-muted-foreground flex items-center gap-2 py-4"><Loader2 className="w-4 h-4 animate-spin" /> Loading…</p>;

const SellerDashboard = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const tab = parseDashboardTab(params.get("tab"));
  const setTab = (t: DashboardTab) =>
    setParams((prev) => { const n = new URLSearchParams(prev); n.set("tab", t); return n; }, { replace: true });
  const [listOpen, setListOpen] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [bidsFor, setBidsFor] = useState<string | null>(null);
  const [shipping, setShipping] = useState<Order | null>(null);
  const uid = user?.id;

  const refreshAll = () => {
    queryClient.invalidateQueries({ queryKey: ["seller-dashboard"] });
    queryClient.invalidateQueries({ queryKey: ["seller-earnings"] });
    queryClient.invalidateQueries({ queryKey: ["marketplace"] });
  };

  const canListQuery = useSellerAccess(uid);
  const canList = canListQuery.data?.canList === true;
  const verification = sellerVerificationState(canListQuery.data?.verification);

  const itemsQuery = useQuery({
    queryKey: ["seller-dashboard", "items", uid],
    enabled: !!uid,
    queryFn: async () => {
      const { data, error, count } = await supabase
        .from("listings")
        .select(LISTING_WITH_IMAGE, { count: "exact" })
        .eq("seller_id", uid!)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(PAGE);
      if (error) throw error;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const rows = ((await signMediaDeep((data ?? []) as any[])) as any[]).map((l) => ({ ...l, image_url: l.posts?.image_url ?? null })) as Listing[];
      return { rows, total: count ?? rows.length };
    },
  });

  const salesQuery = useQuery({
    queryKey: ["seller-dashboard", "sales", uid],
    enabled: !!uid,
    queryFn: async () => {
      const [list, toSend] = await Promise.all([
        supabase.from("marketplace_orders").select("*", { count: "exact" })
          .eq("seller_id", uid!).order("created_at", { ascending: false }).order("id", { ascending: false }).limit(PAGE),
        supabase.from("marketplace_orders").select("id", { count: "exact", head: true })
          .eq("seller_id", uid!).eq("status", "paid").is("refunded_at", null),
      ]);
      if (list.error) throw list.error;
      if (toSend.error) throw toSend.error;
      const orders = list.data ?? [];
      const listingIds = [...new Set(orders.map((o) => o.listing_id))];
      const buyerIds = [...new Set(orders.map((o) => o.buyer_id))];
      const [titles, buyers] = await Promise.all([
        listingIds.length ? supabase.from("listings").select("id, title").in("id", listingIds) : Promise.resolve({ data: [] as { id: string; title: string }[] }),
        buyerIds.length ? supabase.from("profile_directory").select("id, username, display_name, avatar_url").in("id", buyerIds) : Promise.resolve({ data: [] as never[] }),
      ]);
      const titleById = new Map((titles.data ?? []).map((l) => [l.id, l.title]));
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const buyerById = new Map(((buyers.data ?? []) as any[]).map((p) => [p.id, p]));
      const rows = orders.map((o) => ({
        ...o,
        listing: { title: titleById.get(o.listing_id) ?? "Item" },
        counterparty: buyerById.get(o.buyer_id) ?? null,
      })) as unknown as Order[];
      return { rows, total: list.count ?? rows.length, toSend: toSend.count ?? 0 };
    },
  });

  const bidsQuery = useQuery({
    queryKey: ["seller-dashboard", "bids", bidsFor],
    enabled: !!bidsFor,
    queryFn: async () => {
      const { data, error, count } = await supabase
        .from("bids")
        .select("id, bidder_id, amount, created_at", { count: "exact" })
        .eq("listing_id", bidsFor!)
        .order("amount", { ascending: false })
        .order("id", { ascending: false })
        .limit(PAGE);
      if (error) throw error;
      const ids = [...new Set((data ?? []).map((b) => b.bidder_id))];
      const { data: profs } = ids.length
        ? await supabase.from("profile_directory").select("id, username").in("id", ids)
        : { data: [] };
      const names = new Map((profs ?? []).map((p) => [p.id, p.username]));
      return { rows: (data ?? []).map((b) => ({ ...b, username: names.get(b.bidder_id) ?? null })), total: count ?? 0 };
    },
  });

  // A new bid on one of the seller's auctions shows up without a reload.
  useEffect(() => {
    if (!uid) return;
    const channel = supabase
      .channel(`seller-bids-${uid}-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "bids" }, () => {
        queryClient.invalidateQueries({ queryKey: ["seller-dashboard", "items"] });
        queryClient.invalidateQueries({ queryKey: ["seller-dashboard", "bids"] });
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [uid, queryClient]);

  const items = itemsQuery.data?.rows ?? [];
  const inShop = items.filter((l) => showsInShop(l)).length;

  return (
    <div className="min-h-screen bg-background text-foreground p-4 sm:p-6 max-w-2xl mx-auto pb-28 space-y-4">
      <header className="flex items-start gap-3" data-tour="seller-dashboard">
        <div className="flex-1 min-w-0">
          <h1 className="text-2xl font-bold mb-1 flex items-center gap-2"><Store className="w-6 h-6 text-primary" /> Seller dashboard</h1>
          <p className="text-muted-foreground text-sm">List items, follow bids, send what you sold and see what you've earned.</p>
        </div>
        <button onClick={() => setListOpen(true)} disabled={!canList} data-testid="list-item"
          className="action-button action-button-primary flex items-center gap-1.5 shrink-0 disabled:opacity-50">
          <Plus className="w-4 h-4" /> List an item
        </button>
      </header>

      {canListQuery.isSuccess && !canList && (
        <p className="flex items-start gap-2 text-sm text-muted-foreground" data-testid="listing-closed">
          <AlertCircle className="w-4 h-4 text-yellow-500 mt-0.5 shrink-0" />
          {verification === "pending" ? (
            <span>Your seller verification is waiting for review. You can list items once it's approved.</span>
          ) : verification === "approved" ? (
            <span>Your selling is paused at the moment, so you can't list items.</span>
          ) : (
            <span>
              {verification === "none" ? "Get verified as a seller before you list items." : "Your seller verification wasn't approved."}{" "}
              <Link to="/seller-verification" className="text-primary font-semibold">{SELLER_VERIFICATION_COPY[verification].action}</Link>
            </span>
          )}
        </p>
      )}

      <div className="grid grid-cols-3 gap-3">
        <Stat label="In the shop now" value={itemsQuery.isSuccess ? String(inShop) : "—"} testId="stat-in-shop" />
        <Stat label="Sales to send" value={salesQuery.isSuccess ? String(salesQuery.data.toSend) : "—"} testId="stat-to-send" highlight={(salesQuery.data?.toSend ?? 0) > 0} />
        <Stat label="Sales so far" value={salesQuery.isSuccess ? String(salesQuery.data.total) : "—"} testId="stat-sales" />
      </div>

      <div className="flex gap-2 flex-wrap" role="tablist" aria-label="Seller dashboard">
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
            className={`flex items-center gap-1.5 px-4 py-2 rounded-full text-sm font-medium transition ${tab === t.id ? "neo-button-icon-active text-primary" : "neo-button text-muted-foreground"}`}>
            <t.icon className="w-4 h-4" /> {t.label}
          </button>
        ))}
      </div>

      {tab === "items" && (
        <section className="neo-card rounded-3xl p-5" data-testid="seller-items">
          {itemsQuery.isLoading ? loading : itemsQuery.isError ? (
            <Failed retry={() => itemsQuery.refetch()} />
          ) : items.length === 0 ? (
            <p className="text-sm text-muted-foreground py-4" data-testid="seller-empty">
              You haven't listed anything yet. Items you list appear here and in the shop.
            </p>
          ) : (
            <>
              <ul className="divide-y divide-border/40">
                {items.map((l) => {
                  const state = itemState(l);
                  const auction = l.type === "auction";
                  const open = bidsFor === l.id;
                  return (
                    <li key={l.id} className="py-3" data-testid="seller-item">
                      <div className="flex items-center gap-3">
                        <button onClick={() => setOpenId(l.id)} className="shrink-0" aria-label={`Open ${l.title}`}>
                          {l.image_url
                            ? <img src={l.image_url} alt="" className="w-14 h-14 rounded-2xl object-cover" />
                            : <span className="w-14 h-14 rounded-2xl neo-card-inset flex items-center justify-center"><Tag className="w-5 h-5 text-muted-foreground" /></span>}
                        </button>
                        <div className="flex-1 min-w-0">
                          <p className="font-medium truncate">{l.title}</p>
                          <p className="text-xs text-muted-foreground" data-testid="seller-item-price">
                            {auction
                              ? `${l.current_bid != null ? (state === "sold" ? "Winning bid" : "Highest bid") : "Starting bid"} ${formatItemPrice(Number(l.current_bid ?? l.starting_bid ?? 0))}`
                              : `Price ${formatItemPrice(l.price)}`}
                          </p>
                          <p className={`text-xs font-semibold ${state === "live" || state === "on_sale" ? "text-primary" : ""}`} data-testid="seller-item-state">
                            {ITEM_STATE_LABEL[state]}
                            {state === "live" && l.ends_at && <span className="font-normal text-muted-foreground"> · <TimeLeft endsAt={l.ends_at} startsAt={l.starts_at} /></span>}
                            {state === "scheduled" && l.starts_at && <span className="font-normal text-muted-foreground"> · opens {formatAuctionTime(l.starts_at)}</span>}
                          </p>
                        </div>
                        {auction && (
                          <button onClick={() => setBidsFor(open ? null : l.id)} aria-expanded={open}
                            className="neo-button rounded-full px-3 py-1.5 text-xs flex items-center gap-1.5 shrink-0">
                            <Gavel className="w-3.5 h-3.5 text-primary" /> Bids
                            <ChevronDown className={`w-3.5 h-3.5 transition-transform ${open ? "rotate-180" : ""}`} />
                          </button>
                        )}
                      </div>
                      {open && (
                        <div className="mt-2 ml-[4.25rem]" data-testid="seller-item-bids">
                          {bidsQuery.isLoading ? loading : bidsQuery.isError ? (
                            <Failed retry={() => bidsQuery.refetch()} />
                          ) : (bidsQuery.data?.rows.length ?? 0) === 0 ? (
                            <p className="text-xs text-muted-foreground">No bids yet.</p>
                          ) : (
                            <>
                              <ol className="space-y-1">
                                {bidsQuery.data!.rows.map((b, i) => (
                                  <li key={b.id} className="flex items-center gap-2 text-xs" data-testid="seller-bid">
                                    <span className={`font-semibold tabular-nums ${i === 0 ? "text-primary" : ""}`}>{formatItemPrice(Number(b.amount))}</span>
                                    <span className="truncate">@{b.username ?? "member"}</span>
                                    <span className="text-muted-foreground ml-auto shrink-0">{new Date(b.created_at).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
                                  </li>
                                ))}
                              </ol>
                              {bidsQuery.data!.total > bidsQuery.data!.rows.length && (
                                <p className="text-[11px] text-muted-foreground mt-1">Showing the {bidsQuery.data!.rows.length} highest of {bidsQuery.data!.total} bids.</p>
                              )}
                            </>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
              {itemsQuery.data!.total > items.length && (
                <p className="text-xs text-muted-foreground pt-2">Showing your {items.length} newest of {itemsQuery.data!.total} items.</p>
              )}
              <Link to="/marketplace" className="block text-sm text-primary font-semibold pt-3">See how buyers find them in the marketplace</Link>
            </>
          )}
        </section>
      )}

      {tab === "sales" && (
        <section className="neo-card rounded-3xl p-5" data-testid="seller-sales">
          <p className="text-xs text-muted-foreground mb-2">
            Once a buyer has paid, send the item and add its tracking number. The buyer confirms when it arrives, and your payout follows.
          </p>
          {salesQuery.isLoading ? loading : salesQuery.isError ? (
            <Failed retry={() => salesQuery.refetch()} />
          ) : salesQuery.data!.rows.length === 0 ? (
            <p className="text-sm text-muted-foreground py-4" data-testid="seller-empty">No sales yet. Paid orders will appear here to send.</p>
          ) : (
            <>
              <ul className="divide-y divide-border/40">
                {salesQuery.data!.rows.map((o) => {
                  const step = saleStep(o);
                  return (
                    <li key={o.id} className="py-3 flex items-center gap-3" data-testid="seller-sale">
                      <div className="flex-1 min-w-0">
                        <p className="font-medium truncate">{o.listing?.title}</p>
                        <p className="text-xs text-muted-foreground">
                          {o.counterparty?.username ? `@${o.counterparty.username} · ` : ""}
                          you get {formatCents(o.seller_net_cents)} · {new Date(o.created_at).toLocaleDateString()}
                        </p>
                        <p className="text-xs font-semibold" data-testid="seller-sale-status">{earningLabel(o as never)}</p>
                        {o.tracking_number && (
                          <p className="text-xs text-muted-foreground">{o.carrier ?? "Tracking"}: {o.tracking_number}</p>
                        )}
                      </div>
                      {step === "send" && (
                        <button onClick={() => setShipping(o)} className="action-button action-button-primary flex items-center gap-1.5 shrink-0">
                          <Truck className="w-4 h-4" /> Mark as sent
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
              <Link to="/orders" className="block text-sm text-primary font-semibold pt-3">
                {salesQuery.data!.total > salesQuery.data!.rows.length ? `See all ${salesQuery.data!.total} sales` : "Refunds and order details"}
              </Link>
            </>
          )}
        </section>
      )}

      {tab === "earnings" && uid && (
        <section className="neo-card rounded-3xl p-5">
          <SellerEarnings userId={uid} accountReady={false} hideHeading
            setupNote={<>Connect a bank account on the <Link to="/payouts" className="underline">payouts screen</Link> so this money can be sent to you.</>} />
          <Link to="/payouts" className="block text-sm text-primary font-semibold pt-3" data-testid="open-payouts">Balance, pending payouts and payout history</Link>
        </section>
      )}

      <UploadDialog open={listOpen} onOpenChange={setListOpen} startForSale onUploaded={refreshAll} />
      <ListingDialog open={!!openId} onOpenChange={(o) => !o && setOpenId(null)} listingId={openId} />
      <ShipDialog order={shipping} onClose={() => setShipping(null)} onShipped={() => { setShipping(null); refreshAll(); }} />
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

export default SellerDashboard;
