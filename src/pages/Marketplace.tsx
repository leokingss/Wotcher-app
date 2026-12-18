import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Clock, Gavel, Heart, LayoutGrid, Store, Tag } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { LISTING_COLUMNS } from "@/hooks/useListings";
import { signMediaDeep } from "@/lib/mediaUrl";
import { formatItemPrice, mayHaveMore, SHOP_PAGE_SIZE } from "@/lib/shopFeed";
import {
  activeRangeId, hasActiveMarketFilters, MarketCategoryId, MarketFilters, MarketSort, MarketType,
  parseMarketFilters, PRICE_RANGES, TIME_LEFT_RANGES,
} from "@/lib/marketplace";
import { SHOP_CATEGORIES } from "@/components/FeedFilter";
import ListingDialog from "@/components/ListingDialog";
import TimeLeft from "@/components/TimeLeft";
import SaveButton from "@/components/SaveButton";
import WatchButton from "@/components/WatchButton";
import { useListingFavorites } from "@/hooks/useListingFavorites";
import SavedSearches from "@/components/SavedSearches";
import EndingSoon from "@/components/EndingSoon";
import { criteriaFromFilters } from "@/lib/savedSearches";

interface MarketItem {
  id: string;
  type: "fixed" | "auction";
  title: string;
  category: MarketCategoryId;
  display_price: number | null;
  current_bid: number | null;
  starts_at: string | null;
  ends_at: string | null;
  image: string | null;
  isVideo: boolean;
}

const SELECT = `${LISTING_COLUMNS}, category, display_price, posts:post_id(image_url, media_type)`;

const TYPES: { id: MarketType; label: string }[] = [
  { id: "all", label: "All" },
  { id: "fixed", label: "Buy now" },
  { id: "auction", label: "Auctions" },
];

const SORTS: { id: MarketSort; label: string }[] = [
  { id: "newest", label: "Newest" },
  { id: "price_asc", label: "Price: low to high" },
  { id: "price_desc", label: "Price: high to low" },
];

const categoryLabel = (id: string) => SHOP_CATEGORIES.find((c) => c.id === id)?.label ?? "Other";

const fetchPage = async (f: MarketFilters, offset: number, mineIds: string[]) => {
  if (f.mine && mineIds.length === 0) return { items: [] as MarketItem[], count: 0, received: 0 };
  let q = supabase
    .from("listings")
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .select(SELECT as any, offset === 0 ? { count: "exact" } : undefined)
    .eq("status", "active");
  // Auctions stay listed until their end time, including ones that have not opened yet.
  const now = new Date();
  if (f.timeLeft) {
    const hours = TIME_LEFT_RANGES.find((range) => range.id === f.timeLeft)!.hours;
    const deadline = new Date(now.getTime() + hours * 3_600_000).toISOString();
    q = q.eq("type", "auction").gt("ends_at", now.toISOString()).lte("ends_at", deadline);
  } else if (f.type === "fixed") q = q.eq("type", "fixed");
  else if (f.type === "auction") q = q.eq("type", "auction").gt("ends_at", now.toISOString());
  else q = q.or(`type.eq.fixed,ends_at.gt.${now.toISOString()}`);
  if (f.mine) q = q.in("id", mineIds);
  if (f.category) q = q.eq("category", f.category);
  if (f.min != null) q = q.gte("display_price", f.min);
  if (f.max != null) q = q.lte("display_price", f.max);
  if (f.sort === "price_asc") q = q.order("display_price", { ascending: true });
  else if (f.sort === "price_desc") q = q.order("display_price", { ascending: false });
  else q = q.order("created_at", { ascending: false });
  const { data, error, count } = await q.order("id", { ascending: false }).range(offset, offset + SHOP_PAGE_SIZE - 1);
  if (error) throw error;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const rows = (await signMediaDeep((data ?? []) as any[])) as any[];
  const items = rows.map((r): MarketItem => ({
    id: r.id,
    type: r.type,
    title: r.title,
    category: r.category,
    display_price: r.display_price,
    current_bid: r.current_bid,
    starts_at: r.starts_at,
    ends_at: r.ends_at,
    image: r.posts?.image_url ?? null,
    isVideo: r.posts?.media_type === "video",
  }));
  return { items, count: count ?? null, received: rows.length };
};

const Marketplace = () => {
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const filters = parseMarketFilters(params);
  const favorites = useListingFavorites();
  const mineKey = filters.mine ? favorites.ids.join(",") : "";
  const [minText, setMinText] = useState(filters.min?.toString() ?? "");
  const [maxText, setMaxText] = useState(filters.max?.toString() ?? "");

  useEffect(() => {
    setMinText(filters.min?.toString() ?? "");
    setMaxText(filters.max?.toString() ?? "");
  }, [filters.min, filters.max]);

  /** Changes some filters and keeps the rest. */
  const update = (changes: Record<string, string | null>) =>
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      Object.entries(changes).forEach(([k, v]) => (v == null || v === "" ? next.delete(k) : next.set(k, v)));
      return next;
    }, { replace: true });

  // The open item lives in the address, so a notification can link straight to it.
  const openId = params.get("item");
  const setOpenId = (id: string | null) => update({ item: id });

  const query = useInfiniteQuery({
    queryKey: ["marketplace", filters.mine ? "mine" : "all", mineKey, filters.category, filters.type, filters.min, filters.max, filters.timeLeft, filters.sort],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => fetchPage(filters, pageParam, favorites.ids),
    getNextPageParam: (last, pages) =>
      mayHaveMore(last.received) ? pages.reduce((n, p) => n + p.received, 0) : undefined,
  });

  // A new bid changes the price buyers compare, without waiting for a reload.
  useEffect(() => {
    const channel = supabase
      .channel(`marketplace-bids-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "bids" }, () => {
        queryClient.invalidateQueries({ queryKey: ["marketplace"] });
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [queryClient]);

  const items = (query.data?.pages ?? [])
    .flatMap((p) => p.items)
    .filter((it, i, all) => all.findIndex((x) => x.id === it.id) === i);
  const total = query.data?.pages[0]?.count ?? null;
  const rangeId = activeRangeId(filters.min, filters.max);
  const chip = (on: boolean) =>
    `px-3 py-2 rounded-xl text-xs font-medium whitespace-nowrap ${on ? "neo-card-inset text-primary" : "neo-button text-muted-foreground"}`;

  return (
    <div className="min-h-screen bg-background text-foreground pb-28">
      <div className="max-w-3xl mx-auto px-4 pt-6">
        <div className="flex items-center gap-3 mb-5">
          <Link to="/search" aria-label="Back to search" className="neo-button-icon p-2.5">
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <div>
            <h1 className="text-xl font-bold leading-tight flex items-center gap-2">
              <Store className="w-5 h-5 text-primary" /> Marketplace
            </h1>
            <p className="text-xs text-muted-foreground">
              {filters.type === "auction" ? "Browse every live and upcoming auction before you bid." : "Compare buy-now prices with current auction bids."}
            </p>
          </div>
        </div>

        <EndingSoon onOpen={setOpenId} />

        {/* Categories */}
        <div className="flex gap-4 overflow-x-auto scrollbar-none -mx-4 px-4 py-2" role="group" aria-label="Category">
          {[{ id: null, label: "All", icon: LayoutGrid }, ...SHOP_CATEGORIES].map((c) => {
            const Icon = c.icon;
            const on = filters.category === c.id;
            return (
              <button
                key={c.label}
                onClick={() => update({ cat: c.id })}
                aria-pressed={on}
                className="flex flex-col items-center gap-1.5 flex-shrink-0"
              >
                <span className={`neo-button-icon p-3 ${on ? "!text-primary" : ""}`}><Icon className="w-5 h-5" /></span>
                <span className={`text-xs ${on ? "text-primary font-semibold" : "text-muted-foreground"}`}>{c.label}</span>
              </button>
            );
          })}
        </div>

        {/* Kind of sale */}
        <div className="grid grid-cols-3 gap-2 mt-4" role="group" aria-label="Kind of sale" data-tour="marketplace-catalogue">
          {TYPES.map((t) => (
            <button key={t.id} onClick={() => update({ type: t.id === "all" ? null : t.id, time: t.id === "auction" ? filters.timeLeft : null })} aria-pressed={filters.type === t.id} className={chip(filters.type === t.id)}>
              {t.label}
            </button>
          ))}
        </div>

        <button
          onClick={() => {
            if (!favorites.signedIn) { toast.error("Sign in to see your favourites and watched auctions"); return; }
            update({ mine: filters.mine ? null : "1" });
          }}
          aria-pressed={filters.mine}
          className={`${chip(filters.mine)} mt-3 flex items-center gap-1.5`}
        >
          <Heart className="w-3.5 h-3.5" /> My favourites & watched auctions
        </button>

        {/* Price */}
        <p className="text-[11px] uppercase tracking-wide text-muted-foreground font-semibold mt-5 mb-2">Price</p>
        <div className="flex gap-2 overflow-x-auto scrollbar-none -mx-4 px-4 pb-1" role="group" aria-label="Price range">
          <button onClick={() => update({ min: null, max: null })} aria-pressed={filters.min == null && filters.max == null} className={chip(filters.min == null && filters.max == null)}>
            Any price
          </button>
          {PRICE_RANGES.map((r) => (
            <button
              key={r.id}
              onClick={() => update({ min: r.min?.toString() ?? null, max: r.max?.toString() ?? null })}
              aria-pressed={rangeId === r.id}
              className={chip(rangeId === r.id)}
            >
              {r.label}
            </button>
          ))}
        </div>
        <form
          className="flex items-center gap-2 mt-3"
          onSubmit={(e) => { e.preventDefault(); update({ min: minText.trim(), max: maxText.trim() }); }}
        >
          <input
            type="number" min="0" step="0.01" inputMode="decimal" value={minText} onChange={(e) => setMinText(e.target.value)}
            placeholder="Min $" aria-label="Lowest price"
            className="w-full neo-card-inset rounded-lg px-3 py-2 bg-transparent outline-none text-sm"
          />
          <span className="text-muted-foreground text-xs">to</span>
          <input
            type="number" min="0" step="0.01" inputMode="decimal" value={maxText} onChange={(e) => setMaxText(e.target.value)}
            placeholder="Max $" aria-label="Highest price"
            className="w-full neo-card-inset rounded-lg px-3 py-2 bg-transparent outline-none text-sm"
          />
          <button type="submit" className="neo-button px-4 py-2 rounded-lg text-xs font-semibold shrink-0">Apply</button>
        </form>

        {filters.type === "auction" && (
          <div className="mt-5">
            <p className="text-[11px] uppercase tracking-wide text-muted-foreground font-semibold mb-2 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5" /> Time left
            </p>
            <div className="flex gap-2 overflow-x-auto scrollbar-none -mx-4 px-4 pb-1" role="group" aria-label="Time left">
              <button onClick={() => update({ time: null })} aria-pressed={filters.timeLeft == null} className={chip(filters.timeLeft == null)}>
                Any time
              </button>
              {TIME_LEFT_RANGES.map((range) => (
                <button
                  key={range.id}
                  onClick={() => update({ type: "auction", time: range.id })}
                  aria-pressed={filters.timeLeft === range.id}
                  className={chip(filters.timeLeft === range.id)}
                >
                  {range.label}
                </button>
              ))}
            </div>
          </div>
        )}

        <SavedSearches current={criteriaFromFilters(filters)} onApply={update} />

        {/* Result bar */}
        <div className="flex items-center justify-between gap-3 mt-6 mb-3">
          <p className="text-xs text-muted-foreground" data-testid="market-count">
            {query.isLoading ? "Loading…" : total != null ? `${total} ${total === 1 ? "item" : "items"}` : `${items.length} items`}
            {hasActiveMarketFilters(filters) && (
              <button onClick={() => update({ cat: null, type: null, min: null, max: null, time: null, mine: null })} className="ml-2 text-primary font-semibold">
                Clear filters
              </button>
            )}
          </p>
          <select
            aria-label="Sort by"
            value={filters.sort}
            onChange={(e) => update({ sort: e.target.value === "newest" ? null : e.target.value })}
            className="neo-card-inset rounded-lg px-2 py-1.5 bg-transparent text-xs outline-none"
          >
            {SORTS.map((s) => <option key={s.id} value={s.id} className="bg-background text-foreground">{s.label}</option>)}
          </select>
        </div>

        {query.isLoading ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="neo-card rounded-2xl p-2"><div className="aspect-square rounded-xl bg-muted/60 animate-pulse" /></div>
            ))}
          </div>
        ) : query.isError && items.length === 0 ? (
          <div className="neo-card rounded-2xl py-10 px-4 text-center">
            <p className="text-sm text-muted-foreground mb-3">The marketplace couldn't be loaded.</p>
            <button onClick={() => query.refetch()} className="neo-button px-4 py-2 rounded-lg text-xs font-semibold">Try again</button>
          </div>
        ) : items.length === 0 ? (
          <div className="neo-card rounded-2xl py-10 px-4 text-center" data-testid="market-empty">
            <p className="text-sm text-muted-foreground">
              {filters.mine && favorites.ids.length === 0 ? "You haven't added a favourite or watched an auction yet." : hasActiveMarketFilters(filters) ? "Nothing matches these filters right now." : "Nothing is for sale yet."}
            </p>
          </div>
        ) : (
          <>
            {filters.type === "all" && !query.hasNextPage && !items.some((it) => it.type === "auction") && (
              <p className="text-xs text-muted-foreground mb-3" data-testid="market-auction-empty">
                No live or upcoming auctions right now. New auctions will appear here beside buy-now items.
              </p>
            )}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
              {items.map((it) => (
                <article key={it.id} className="neo-card rounded-2xl p-2 flex flex-col" data-testid="market-item">
                  <div className="relative aspect-square rounded-xl overflow-hidden bg-muted">
                    {!it.image ? (
                      <div className="w-full h-full flex items-center justify-center"><Tag className="w-8 h-8 text-muted-foreground" /></div>
                    ) : it.isVideo ? (
                      <video src={it.image} className="w-full h-full object-cover" muted playsInline preload="metadata" />
                    ) : (
                      <img src={it.image} alt={it.title} className="w-full h-full object-cover" loading="lazy" />
                    )}
                    <span className="absolute top-2 left-2 px-2 py-1 rounded-full text-[10px] font-semibold bg-background/80 backdrop-blur-md flex items-center gap-1">
                      {it.type === "auction" ? <><Gavel className="w-3 h-3" /> Auction</> : <><Tag className="w-3 h-3" /> Buy now</>}
                    </span>
                    <WatchButton
                      listingId={it.id} type={it.type} title={it.title} startsAt={it.starts_at} endsAt={it.ends_at}
                      className="absolute top-2 right-2 w-8 h-8 rounded-full"
                    />
                    <SaveButton
                      itemType="listing" itemId={it.id} itemTitle={it.title}
                      className="absolute bottom-2 right-2 w-8 h-8 rounded-full" iconClassName="w-4 h-4 text-white"
                    />
                  </div>
                  <button onClick={() => setOpenId(it.id)} className="text-left px-1 pt-2.5 pb-1 flex-1" aria-label={`Open ${it.title}`}>
                    <p className="text-[10px] uppercase tracking-wider text-muted-foreground" data-testid="market-item-category">{categoryLabel(it.category)}</p>
                    <h2 className="text-sm font-semibold truncate">{it.title}</h2>
                    <p className="text-[10px] uppercase tracking-wider text-muted-foreground mt-1" data-testid="market-item-price-label">
                      {it.type === "auction" ? (it.current_bid != null ? "Current bid" : "Starting bid") : "Buy now price"}
                    </p>
                    <p className="text-base font-bold tabular-nums mt-0.5" data-testid="market-item-price">{formatItemPrice(it.display_price)}</p>
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      {it.type === "auction"
                        ? <TimeLeft endsAt={it.ends_at} startsAt={it.starts_at} compact />
                        : "Available now"}
                    </p>
                  </button>
                </article>
              ))}
            </div>
            {query.hasNextPage && (
              <button
                onClick={() => query.fetchNextPage()}
                disabled={query.isFetchingNextPage}
                className="neo-button w-full py-3 rounded-xl text-sm font-medium mt-5"
              >
                {query.isFetchingNextPage ? "Loading…" : "Show more"}
              </button>
            )}
          </>
        )}
      </div>

      <ListingDialog open={!!openId} onOpenChange={(o) => !o && setOpenId(null)} listingId={openId} />
    </div>
  );
};

export default Marketplace;
