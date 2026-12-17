import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { earningLabel, formatCents, payoutGroup } from "@/lib/sellerEarnings";

const PAGE = 50;
const COLUMNS = "id, listing_id, status, payout_status, seller_net_cents, refunded_at, release_after, released_at, created_at";

async function load(userId: string) {
  const [summary, pending, history] = await Promise.all([
    supabase.rpc("my_seller_earnings"),
    supabase.from("marketplace_orders").select(COLUMNS, { count: "exact" })
      .eq("seller_id", userId).in("status", ["paid", "shipped", "delivered"]).neq("payout_status", "released").is("refunded_at", null)
      .order("created_at", { ascending: false }).order("id").limit(PAGE),
    supabase.from("marketplace_orders").select(COLUMNS, { count: "exact" })
      .eq("seller_id", userId).eq("payout_status", "released").is("refunded_at", null)
      .order("released_at", { ascending: false }).order("id").limit(PAGE),
  ]);
  if (summary.error) throw summary.error;
  if (pending.error) throw pending.error;
  if (history.error) throw history.error;
  const rows = [...(pending.data ?? []), ...(history.data ?? [])];
  const ids = [...new Set(rows.map((o) => o.listing_id))];
  const titles = new Map<string, string>();
  if (ids.length) {
    const { data, error } = await supabase.from("listings").select("id, title").in("id", ids);
    if (error) throw error;
    (data ?? []).forEach((l) => titles.set(l.id, l.title));
  }
  const s = summary.data?.[0];
  return {
    awaiting: Number(s?.awaiting_payment_cents ?? 0),
    onTheWay: Number(s?.on_the_way_cents ?? 0),
    paidOut: Number(s?.paid_out_cents ?? 0),
    pending: (pending.data ?? []).filter((o) => payoutGroup(o) === "pending").map((o) => ({ ...o, title: titles.get(o.listing_id) ?? "Item" })),
    pendingTotal: pending.count ?? 0,
    history: (history.data ?? []).map((o) => ({ ...o, title: titles.get(o.listing_id) ?? "Item" })),
    historyTotal: history.count ?? 0,
  };
}

const day = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "");

/** The seller's money: balance, payouts still to come and payouts already sent. */
export const PayoutLedger = ({ userId }: { userId: string }) => {
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ["seller-earnings", "ledger", userId], queryFn: () => load(userId) });

  if (isLoading) return <p className="flex items-center gap-2 text-muted-foreground text-sm"><Loader2 className="size-4 animate-spin" /> Loading your payouts…</p>;
  if (isError || !data) {
    return <p className="text-sm text-muted-foreground">Your payouts couldn't be loaded. <button className="text-primary font-semibold" onClick={() => refetch()}>Try again</button></p>;
  }

  return (
    <div className="space-y-6" data-testid="payout-ledger">
      <section>
        <h2 className="text-lg font-semibold mb-1">Balance</h2>
        <p className="text-sm text-muted-foreground mb-3">Your share of each sale after the 12% fee.</p>
        <div className="grid grid-cols-3 gap-3">
          <Total label="Waiting for buyers to pay" cents={data.awaiting} testId="payout-awaiting" />
          <Total label="On its way to you" cents={data.onTheWay} testId="payout-balance" />
          <Total label="Paid to your bank" cents={data.paidOut} testId="payout-paid" highlight />
        </div>
      </section>

      <section data-testid="payout-pending">
        <h2 className="text-lg font-semibold mb-1">Pending payouts</h2>
        <p className="text-sm text-muted-foreground mb-2">
          A sale is paid out after the buyer confirms delivery and a short safety hold.
        </p>
        {data.pending.length === 0 ? (
          <p className="text-sm text-muted-foreground" data-testid="payout-pending-empty">Nothing waiting to be paid out.</p>
        ) : (
          <ul className="divide-y divide-border">
            {data.pending.map((o) => (
              <li key={o.id} className="py-3 flex items-start gap-3" data-testid="payout-pending-row">
                <div className="flex-1 min-w-0">
                  <p className="font-medium truncate">{o.title}</p>
                  <p className="text-xs text-muted-foreground">{earningLabel(o)}</p>
                </div>
                <p className="font-semibold tabular-nums">{formatCents(o.seller_net_cents)}</p>
              </li>
            ))}
          </ul>
        )}
        {data.pendingTotal > data.pending.length && (
          <p className="text-xs text-muted-foreground pt-1">Showing the {data.pending.length} newest of {data.pendingTotal}.</p>
        )}
      </section>

      <section data-testid="payout-history">
        <h2 className="text-lg font-semibold mb-2">Payout history</h2>
        {data.history.length === 0 ? (
          <p className="text-sm text-muted-foreground" data-testid="payout-history-empty">No payouts have been sent yet.</p>
        ) : (
          <ul className="divide-y divide-border">
            {data.history.map((o) => (
              <li key={o.id} className="py-3 flex items-start gap-3" data-testid="payout-history-row">
                <div className="flex-1 min-w-0">
                  <p className="font-medium truncate">{o.title}</p>
                  <p className="text-xs text-muted-foreground">Sent {day(o.released_at)}</p>
                </div>
                <p className="font-semibold tabular-nums text-primary">{formatCents(o.seller_net_cents)}</p>
              </li>
            ))}
          </ul>
        )}
        {data.historyTotal > data.history.length && (
          <p className="text-xs text-muted-foreground pt-1">Showing the {data.history.length} latest of {data.historyTotal} payouts.</p>
        )}
      </section>
    </div>
  );
};

const Total = ({ label, cents, highlight, testId }: { label: string; cents: number; highlight?: boolean; testId: string }) => (
  <div className="neo-card-inset rounded-xl p-3">
    <p className={`text-lg font-bold tabular-nums ${highlight ? "text-primary" : ""}`} data-testid={testId}>{formatCents(cents)}</p>
    <p className="text-[11px] text-muted-foreground leading-tight">{label}</p>
  </div>
);
