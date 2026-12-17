import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { earningLabel, earningStage, formatCents, sellerNetCents } from "@/lib/sellerEarnings";

const RECENT = 30;

interface Row {
  key: string;
  title: string;
  netCents: number;
  label: string;
  paidOut: boolean;
  date: string | null;
}

async function loadEarnings(userId: string) {
  const [summary, orders, wins] = await Promise.all([
    supabase.rpc("my_seller_earnings"),
    supabase
      .from("marketplace_orders")
      .select("id, listing_id, status, payout_status, seller_net_cents, refunded_at, release_after, released_at, created_at")
      .eq("seller_id", userId)
      .order("created_at", { ascending: false })
      .order("id")
      .limit(RECENT),
    supabase
      .from("listings")
      .select("id, title, current_bid, sold_at")
      .eq("seller_id", userId)
      .eq("type", "auction")
      .eq("status", "sold")
      .order("sold_at", { ascending: false })
      .order("id")
      .limit(RECENT),
  ]);
  if (summary.error) throw summary.error;
  if (orders.error) throw orders.error;
  if (wins.error) throw wins.error;

  const orderRows = orders.data ?? [];
  const winRows = wins.data ?? [];
  const missing = Array.from(new Set(orderRows.map((o) => o.listing_id))).filter(
    (id) => !winRows.some((w) => w.id === id),
  );
  const titles = new Map<string, string>(winRows.map((w) => [w.id, w.title]));
  if (missing.length) {
    const { data, error } = await supabase.from("listings").select("id, title").in("id", missing);
    if (error) throw error;
    (data ?? []).forEach((l) => titles.set(l.id, l.title));
  }

  const live = new Set(
    orderRows.filter((o) => !["cancelled"].includes(earningStage(o))).map((o) => o.listing_id),
  );
  const rows: Row[] = [
    // Auctions that ended with a winner who has not started paying yet
    ...winRows
      .filter((w) => !live.has(w.id) && w.current_bid != null)
      .map((w) => ({
        key: `win-${w.id}`,
        title: w.title,
        netCents: sellerNetCents(Math.round(Number(w.current_bid) * 100)),
        label: "Auction won — waiting for the buyer to pay",
        paidOut: false,
        date: w.sold_at,
      })),
    ...orderRows.map((o) => ({
      key: o.id,
      title: titles.get(o.listing_id) ?? "Item",
      netCents: o.seller_net_cents,
      label: earningLabel(o),
      paidOut: earningStage(o) === "paid_out",
      date: o.created_at,
    })),
  ].sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));

  const s = summary.data?.[0];
  return {
    awaiting: Number(s?.awaiting_payment_cents ?? 0),
    onTheWay: Number(s?.on_the_way_cents ?? 0),
    paidOut: Number(s?.paid_out_cents ?? 0),
    rows,
  };
}

export const SellerEarnings = ({ userId, accountReady, setupNote, hideHeading }: { userId: string; accountReady: boolean; setupNote?: React.ReactNode; hideHeading?: boolean }) => {
  const { data, isLoading, error } = useQuery({
    queryKey: ["seller-earnings", userId],
    queryFn: () => loadEarnings(userId),
  });

  return (
    <section className={hideHeading ? "" : "mt-8"} data-testid="seller-earnings">
      {!hideHeading && <h2 className="text-lg font-semibold mb-1">Your earnings</h2>}
      <p className="text-sm text-muted-foreground mb-4">
        When an auction ends, the winner pays, you send the item, and your share goes to your bank
        account by itself after the buyer confirms delivery and a short safety hold.
      </p>

      {isLoading ? (
        <div className="flex items-center gap-2 text-muted-foreground text-sm">
          <Loader2 className="size-4 animate-spin" /> Loading earnings…
        </div>
      ) : error ? (
        <p className="text-sm text-destructive">Your earnings could not be loaded. Please try again.</p>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-3 mb-5">
            <Total label="Waiting for payment" cents={data!.awaiting} testId="earn-awaiting" />
            <Total label="On its way to you" cents={data!.onTheWay} testId="earn-on-the-way" />
            <Total label="Paid out" cents={data!.paidOut} testId="earn-paid-out" highlight />
          </div>

          {!accountReady && (data!.awaiting > 0 || data!.onTheWay > 0) && (
            <p className="text-sm text-yellow-500 mb-4">
              {setupNote ?? "Finish the steps above so this money can be sent to your bank."}
            </p>
          )}

          {data!.rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No sales yet. Money from your auctions and items will show up here.
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {data!.rows.map((r) => (
                <li key={r.key} className="py-3 flex items-start gap-3" data-testid="earning-row">
                  <div className="flex-1 min-w-0">
                    <p className="font-medium truncate">{r.title}</p>
                    <p className="text-xs text-muted-foreground">{r.label}</p>
                  </div>
                  <p className={`font-semibold tabular-nums ${r.paidOut ? "text-primary" : ""}`}>
                    {formatCents(r.netCents)}
                  </p>
                </li>
              ))}
            </ul>
          )}

          <p className="text-xs text-muted-foreground mt-4">
            Amounts are your share after the 12% fee.{" "}
            <Link to="/orders" className="underline">Manage your sales</Link> to add tracking.
          </p>
        </>
      )}
    </section>
  );
};

const Total = ({ label, cents, highlight, testId }: { label: string; cents: number; highlight?: boolean; testId: string }) => (
  <div className="neo-card-inset rounded-xl p-3">
    <p className={`text-lg font-bold tabular-nums ${highlight ? "text-primary" : ""}`} data-testid={testId}>
      {formatCents(cents)}
    </p>
    <p className="text-[11px] text-muted-foreground leading-tight">{label}</p>
  </div>
);
