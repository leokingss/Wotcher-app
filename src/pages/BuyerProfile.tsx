import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, Circle, Clock, Gavel, Heart, Loader2, MapPin, Package, ShieldCheck, User, XCircle } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useBuyerProfile } from "@/hooks/useBuyerProfile";
import { useBidderRegistration } from "@/hooks/useBidderRegistration";
import { useDefaultShippingAddress } from "@/hooks/useShippingAddress";
import { useSavedLists } from "@/hooks/useSavedLists";
import { LISTING_WITH_IMAGE } from "@/hooks/useListings";
import { signMediaDeep } from "@/lib/mediaUrl";
import {
  BID_OUTCOME_LABEL, bidOutcome, buyerDetailsSchema, highestBidPerListing, ORDER_STATUS_LABEL,
  VERIFICATION_COPY, verificationState, type BidOutcome,
} from "@/lib/buyerProfile";
import ShippingAddressDialog from "@/components/ShippingAddressDialog";
import ListingDialog from "@/components/ListingDialog";

const money = (n: number) =>
  new Intl.NumberFormat(undefined, { style: "currency", currency: "USD" }).format(n);

const inputClass = "neo-card-inset rounded-xl px-3 py-2 w-full text-sm bg-transparent outline-none mt-1";
const labelClass = "text-[11px] uppercase tracking-wide text-muted-foreground font-semibold";

const TABS = [
  { id: "bids", label: "Bids", icon: Gavel },
  { id: "purchases", label: "Purchases", icon: Package },
  { id: "saved", label: "Saved", icon: Heart },
] as const;
type TabId = (typeof TABS)[number]["id"];

interface ActivityListing {
  id: string;
  title: string;
  type: "fixed" | "auction";
  status: "active" | "sold" | "ended" | "cancelled";
  price: number | null;
  starting_bid: number | null;
  current_bid: number | null;
  current_bidder_id: string | null;
  ends_at: string | null;
  image_url: string | null;
}

const loadListings = async (ids: string[]): Promise<Map<string, ActivityListing>> => {
  if (!ids.length) return new Map();
  const { data, error } = await supabase.from("listings").select(LISTING_WITH_IMAGE).in("id", ids);
  if (error) throw error;
  const rows = (await signMediaDeep((data ?? []) as any[])) as any[];
  return new Map(rows.map((r) => [r.id, { ...r, image_url: r.posts?.image_url ?? null } as ActivityListing]));
};

const Section = ({ icon: Icon, title, done, children, testId }: {
  icon: typeof User; title: string; done: boolean; children: React.ReactNode; testId: string;
}) => (
  <section className="neo-card rounded-3xl p-5 space-y-3" data-testid={testId}>
    <div className="flex items-center gap-2">
      <Icon className="w-5 h-5 text-primary" />
      <h2 className="font-semibold flex-1">{title}</h2>
      {done
        ? <CheckCircle2 className="w-5 h-5 text-primary" aria-label="Done" />
        : <Circle className="w-5 h-5 text-muted-foreground" aria-label="Not done yet" />}
    </div>
    {children}
  </section>
);

const Thumb = ({ src, alt }: { src: string | null; alt: string }) => (
  <div className="w-14 h-14 rounded-xl overflow-hidden neo-card-inset shrink-0">
    {src && <img src={src} alt={alt} className="w-full h-full object-cover" loading="lazy" />}
  </div>
);

const OUTCOME_TONE: Record<BidOutcome, string> = {
  winning: "text-primary",
  won_unpaid: "text-primary",
  won_paid: "text-foreground",
  closing: "text-muted-foreground",
  outbid: "text-destructive",
  lost: "text-muted-foreground",
};

const BuyerProfile = () => {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const tab: TabId = (TABS.find((t) => t.id === params.get("tab"))?.id ?? "bids") as TabId;
  const setTab = (id: TabId) => setParams((prev) => { const p = new URLSearchParams(prev); p.set("tab", id); return p; }, { replace: true });

  const { profile, loading: profileLoading, save } = useBuyerProfile(user?.id);
  const { registration, loading: regLoading } = useBidderRegistration(user?.id);
  const { address, loading: addrLoading, refresh: refreshAddress } = useDefaultShippingAddress(user?.id);
  const { itemsByList } = useSavedLists();

  const [form, setForm] = useState({ full_name: "", email: "", phone: "" });
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [addrOpen, setAddrOpen] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  useEffect(() => {
    if (profile) setForm({ full_name: profile.full_name, email: profile.email, phone: profile.phone });
    else if (user?.email) setForm((f) => (f.email ? f : { ...f, email: user.email ?? "" }));
  }, [profile, user?.email]);

  const saveDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = buyerDetailsSchema.safeParse(form);
    if (!parsed.success) { toast.error(parsed.error.issues[0]?.message ?? "Check your details"); return; }
    setSaving(true);
    const { error } = await save(parsed.data);
    setSaving(false);
    if (error) { toast.error("Your details couldn't be saved. Please try again."); return; }
    toast.success("Details saved");
    setEditing(false);
  };

  const bidsQuery = useQuery({
    queryKey: ["buyer-activity", "bids", user?.id],
    enabled: !!user && tab === "bids",
    queryFn: async () => {
      const { data, error } = await supabase
        .from("bids")
        .select("id, listing_id, amount, created_at")
        .eq("bidder_id", user!.id)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(200);
      if (error) throw error;
      const mine = highestBidPerListing((data ?? []).map((b) => ({ ...b, amount: Number(b.amount) })));
      const ids = mine.map((b) => b.listing_id);
      const listings = await loadListings(ids);
      const { data: orders, error: oErr } = ids.length
        ? await supabase.from("marketplace_orders").select("listing_id, paid_at").eq("buyer_id", user!.id).in("listing_id", ids)
        : { data: [], error: null };
      if (oErr) throw oErr;
      const paid = new Set((orders ?? []).filter((o) => o.paid_at).map((o) => o.listing_id));
      return mine
        .filter((b) => listings.has(b.listing_id))
        .map((b) => {
          const listing = listings.get(b.listing_id)!;
          return { bid: b, listing, outcome: bidOutcome(listing, user!.id, paid.has(b.listing_id)) };
        });
    },
  });

  const purchasesQuery = useQuery({
    queryKey: ["buyer-activity", "purchases", user?.id],
    enabled: !!user && tab === "purchases",
    queryFn: async () => {
      const { data, error, count } = await supabase
        .from("marketplace_orders")
        .select("id, listing_id, amount_cents, status, created_at", { count: "exact" })
        .eq("buyer_id", user!.id)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(10);
      if (error) throw error;
      const listings = await loadListings(Array.from(new Set((data ?? []).map((o) => o.listing_id))));
      return { total: count ?? 0, rows: (data ?? []).map((o) => ({ order: o, listing: listings.get(o.listing_id) ?? null })) };
    },
  });

  const savedIds = Array.from(new Set(
    Object.values(itemsByList).flat().filter((i) => i.item_type === "listing").map((i) => i.item_id),
  ));
  const savedQuery = useQuery({
    queryKey: ["buyer-activity", "saved", user?.id, savedIds.join(",")],
    enabled: !!user && tab === "saved",
    queryFn: async () => Array.from((await loadListings(savedIds.slice(0, 50))).values()),
  });

  if (!user) return <div className="p-6 text-muted-foreground">Sign in to see your buyer profile.</div>;

  const state = verificationState(registration);
  const copy = VERIFICATION_COPY[state];
  const VerifyIcon = state === "approved" ? CheckCircle2 : state === "pending" ? Clock : state === "none" ? ShieldCheck : XCircle;
  const showForm = !profile || editing;

  return (
    <div className="min-h-screen bg-background text-foreground p-4 sm:p-6 max-w-2xl mx-auto pb-28 space-y-4">
      <header>
        <h1 className="text-2xl font-bold mb-1">Buyer profile</h1>
        <p className="text-muted-foreground text-sm">
          Your private details for buying and bidding. Only you and our review team can see them.
        </p>
      </header>

      <Section icon={User} title="Your details" done={!!profile} testId="buyer-details">
        {profileLoading ? (
          <p className="text-sm text-muted-foreground flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Loading…</p>
        ) : showForm ? (
          <form onSubmit={saveDetails} className="space-y-3">
            <div>
              <label htmlFor="buyer-name" className={labelClass}>Full name</label>
              <input id="buyer-name" className={inputClass} autoComplete="name" maxLength={100}
                value={form.full_name} onChange={(e) => setForm((f) => ({ ...f, full_name: e.target.value }))} />
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="buyer-email" className={labelClass}>Email</label>
                <input id="buyer-email" type="email" className={inputClass} autoComplete="email" maxLength={255}
                  value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} />
              </div>
              <div>
                <label htmlFor="buyer-phone" className={labelClass}>Phone</label>
                <input id="buyer-phone" type="tel" className={inputClass} autoComplete="tel" maxLength={30}
                  value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} />
              </div>
            </div>
            <div className="flex gap-2">
              <button type="submit" disabled={saving} className="action-button action-button-primary">
                {saving ? "Saving…" : "Save details"}
              </button>
              {profile && (
                <button type="button" className="action-button action-button-outline"
                  onClick={() => { setEditing(false); setForm({ full_name: profile.full_name, email: profile.email, phone: profile.phone }); }}>
                  Cancel
                </button>
              )}
            </div>
          </form>
        ) : (
          <div className="flex items-start gap-3">
            <div className="flex-1 min-w-0 text-sm space-y-0.5" data-testid="buyer-details-saved">
              <p className="font-medium truncate">{profile.full_name}</p>
              <p className="text-muted-foreground truncate">{profile.email}</p>
              <p className="text-muted-foreground">{profile.phone}</p>
            </div>
            <button className="action-button action-button-outline" onClick={() => setEditing(true)}>Edit</button>
          </div>
        )}
      </Section>

      <Section icon={ShieldCheck} title="Verification" done={state === "approved"} testId="buyer-verification">
        {regLoading && !registration ? (
          <p className="text-sm text-muted-foreground flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Loading…</p>
        ) : (
          <div className="space-y-2 text-sm">
            <p className="flex items-center gap-2 font-medium" data-testid="verification-status">
              <VerifyIcon className={`w-4 h-4 ${state === "approved" ? "text-primary" : state === "pending" || state === "none" ? "text-muted-foreground" : "text-destructive"}`} />
              {copy.label}
            </p>
            <p className="text-muted-foreground">{copy.detail}</p>
            {state === "approved" && registration?.approved_cap != null && (
              <p data-testid="verification-limit">
                Spending limit: <span className="font-semibold">{money(Number(registration.approved_cap))}</span>
                {registration.expires_at && (
                  <span className="text-muted-foreground"> · until {new Date(registration.expires_at).toLocaleDateString()}</span>
                )}
              </p>
            )}
            {registration?.reviewer_notes && state !== "pending" && (
              <p className="text-muted-foreground" data-testid="verification-note">Note from our team: {registration.reviewer_notes}</p>
            )}
            {copy.action && (
              <Link to="/bidder-registration"
                className={`action-button inline-block ${state === "approved" ? "action-button-outline" : "action-button-primary"}`}>
                {copy.action}
              </Link>
            )}
            {state === "approved" && (
              <p className="text-xs text-muted-foreground">Asking for a higher limit pauses bidding until our team has reviewed it.</p>
            )}
          </div>
        )}
      </Section>

      <Section icon={MapPin} title="Delivery details" done={!!address} testId="buyer-delivery">
        {addrLoading ? (
          <p className="text-sm text-muted-foreground flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Loading…</p>
        ) : (
          <div className="flex items-start gap-3">
            <div className="flex-1 min-w-0 text-sm" data-testid="buyer-delivery-address">
              {address ? (
                <>
                  <p className="font-medium truncate">{address.full_name}</p>
                  <p className="text-muted-foreground">
                    {[address.line1, address.line2].filter(Boolean).join(", ")}
                  </p>
                  <p className="text-muted-foreground">
                    {[address.city, address.region, address.postal_code, address.country].filter(Boolean).join(", ")}
                  </p>
                  {address.phone && <p className="text-muted-foreground">{address.phone}</p>}
                </>
              ) : (
                <p className="text-muted-foreground">No address saved yet. Sellers send your items here.</p>
              )}
            </div>
            <button className={`action-button ${address ? "action-button-outline" : "action-button-primary"}`} onClick={() => setAddrOpen(true)}>
              {address ? "Edit" : "Add address"}
            </button>
          </div>
        )}
      </Section>

      <section className="space-y-3 pt-2" data-testid="buyer-activity">
        <h2 className="text-lg font-bold">Shopping activity</h2>
        <div className="flex gap-2" role="tablist" aria-label="Shopping activity">
          {TABS.map((t) => (
            <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
              className={`flex items-center gap-1.5 px-4 py-2 rounded-full text-sm font-medium transition ${tab === t.id ? "neo-button-icon-active text-primary" : "neo-button text-muted-foreground"}`}>
              <t.icon className="w-4 h-4" /> {t.label}
            </button>
          ))}
        </div>

        {tab === "bids" && (
          <ActivityList query={bidsQuery} empty="You haven't bid on anything yet.">
            {(bidsQuery.data ?? []).map(({ bid, listing, outcome }) => (
              <button key={bid.id} onClick={() => setOpenId(listing.id)} data-testid="activity-bid"
                className="w-full flex items-center gap-3 text-left py-2">
                <Thumb src={listing.image_url} alt={listing.title} />
                <div className="flex-1 min-w-0">
                  <p className="font-medium truncate">{listing.title}</p>
                  <p className="text-xs text-muted-foreground">
                    Your bid {money(bid.amount)}
                    {listing.current_bid != null && ` · highest ${money(Number(listing.current_bid))}`}
                  </p>
                  <p className={`text-xs font-semibold ${OUTCOME_TONE[outcome]}`} data-testid="activity-bid-outcome">{BID_OUTCOME_LABEL[outcome]}</p>
                </div>
              </button>
            ))}
          </ActivityList>
        )}

        {tab === "purchases" && (
          <ActivityList query={purchasesQuery} empty="You haven't bought anything yet." isEmpty={(purchasesQuery.data?.rows.length ?? 0) === 0}>
            {(purchasesQuery.data?.rows ?? []).map(({ order, listing }) => (
              <div key={order.id} className="flex items-center gap-3 py-2" data-testid="activity-purchase">
                <Thumb src={listing?.image_url ?? null} alt={listing?.title ?? "Item"} />
                <div className="flex-1 min-w-0">
                  <p className="font-medium truncate">{listing?.title ?? "Item"}</p>
                  <p className="text-xs text-muted-foreground">
                    {money(order.amount_cents / 100)} · {new Date(order.created_at).toLocaleDateString()}
                  </p>
                  <p className="text-xs font-semibold">{ORDER_STATUS_LABEL[order.status] ?? order.status}</p>
                </div>
              </div>
            ))}
            <Link to="/orders" className="block text-sm text-primary font-semibold pt-2">
              {(purchasesQuery.data?.total ?? 0) > (purchasesQuery.data?.rows.length ?? 0)
                ? `See all ${purchasesQuery.data?.total} orders`
                : "Track and manage orders"}
            </Link>
          </ActivityList>
        )}

        {tab === "saved" && (
          <ActivityList query={savedQuery} empty="You haven't saved any items yet.">
            {(savedQuery.data ?? []).map((l) => (
              <button key={l.id} onClick={() => setOpenId(l.id)} data-testid="activity-saved"
                className="w-full flex items-center gap-3 text-left py-2">
                <Thumb src={l.image_url} alt={l.title} />
                <div className="flex-1 min-w-0">
                  <p className="font-medium truncate">{l.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {l.type === "auction"
                      ? `${l.current_bid != null ? "Current bid" : "Starting bid"} ${money(Number(l.current_bid ?? l.starting_bid ?? 0))}`
                      : money(Number(l.price ?? 0))}
                    {l.status !== "active" && " · no longer available"}
                  </p>
                </div>
              </button>
            ))}
          </ActivityList>
        )}
      </section>

      <ShippingAddressDialog open={addrOpen} onOpenChange={setAddrOpen} onSaved={refreshAddress} />
      <ListingDialog open={!!openId} onOpenChange={(o) => !o && setOpenId(null)} listingId={openId} />
    </div>
  );
};

const ActivityList = ({ query, empty, isEmpty, children }: {
  query: { isLoading: boolean; isError: boolean; data?: unknown; refetch: () => unknown };
  empty: string; isEmpty?: boolean; children: React.ReactNode;
}) => {
  if (query.isLoading) {
    return <p className="text-sm text-muted-foreground flex items-center gap-2 py-4"><Loader2 className="w-4 h-4 animate-spin" /> Loading…</p>;
  }
  if (query.isError) {
    return (
      <p className="text-sm text-muted-foreground py-4">
        This couldn't be loaded. <button className="text-primary font-semibold" onClick={() => query.refetch()}>Try again</button>
      </p>
    );
  }
  const none = isEmpty ?? (Array.isArray(query.data) && query.data.length === 0);
  if (none) return <p className="text-sm text-muted-foreground py-4" data-testid="activity-empty">{empty}</p>;
  return <div className="divide-y divide-border/40">{children}</div>;
};

export default BuyerProfile;
