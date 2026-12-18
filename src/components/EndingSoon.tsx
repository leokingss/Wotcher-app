import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Flame, Tag } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { LISTING_COLUMNS } from "@/hooks/useListings";
import { signMediaDeep } from "@/lib/mediaUrl";
import { formatItemPrice } from "@/lib/shopFeed";
import { ENDING_SOON_HOURS, ENDING_SOON_LIMIT } from "@/lib/savedSearches";
import TimeLeft from "@/components/TimeLeft";

interface Soon {
  id: string; title: string; display_price: number | null; current_bid: number | null;
  ends_at: string; image: string | null; isVideo: boolean;
}

const SELECT = `${LISTING_COLUMNS}, display_price, posts:post_id(image_url, media_type)`;

/** Open auctions closing within the next day, soonest first. */
const EndingSoon = ({ onOpen }: { onOpen: (listingId: string) => void }) => {
  const query = useQuery({
    queryKey: ["marketplace", "ending-soon"],
    refetchInterval: 60_000,
    queryFn: async () => {
      const now = new Date();
      const deadline = new Date(now.getTime() + ENDING_SOON_HOURS * 3_600_000).toISOString();
      const { data, error } = await supabase
        .from("listings")
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        .select(SELECT as any)
        .eq("status", "active").eq("type", "auction")
        .gt("ends_at", now.toISOString()).lte("ends_at", deadline)
        .or(`starts_at.is.null,starts_at.lte.${now.toISOString()}`)
        .order("ends_at", { ascending: true }).order("id", { ascending: true })
        .limit(ENDING_SOON_LIMIT);
      if (error) throw error;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const rows = (await signMediaDeep((data ?? []) as any[])) as any[];
      return rows.map((r): Soon => ({
        id: r.id, title: r.title, display_price: r.display_price, current_bid: r.current_bid, ends_at: r.ends_at,
        image: r.posts?.image_url ?? null, isVideo: r.posts?.media_type === "video",
      }));
    },
  });
  const items = query.data ?? [];

  return (
    <section aria-labelledby="ending-soon-heading" className="mb-4" data-testid="ending-soon">
      <h2 id="ending-soon-heading" className="text-sm font-bold flex items-center gap-1.5 mb-2">
        <Flame className="w-4 h-4 text-primary" aria-hidden="true" /> Ending soon
      </h2>
      {query.isLoading ? (
        <div className="flex gap-3 overflow-hidden" role="status" aria-label="Loading auctions ending soon">
          {[0, 1, 2].map((i) => <div key={i} className="w-32 h-40 shrink-0 rounded-2xl bg-muted/60 animate-pulse" />)}
        </div>
      ) : query.isError ? (
        <p className="text-xs text-muted-foreground" role="alert">
          Auctions ending soon couldn't be loaded.{" "}
          <button type="button" onClick={() => query.refetch()} className="text-primary font-semibold underline">Try again</button>
        </p>
      ) : items.length === 0 ? (
        <p className="text-xs text-muted-foreground" data-testid="ending-soon-empty">
          No auctions are closing in the next {ENDING_SOON_HOURS} hours.{" "}
          <Link to="/seller" className="text-primary font-semibold underline">List an item</Link>
        </p>
      ) : (
        <ul className="flex gap-3 overflow-x-auto scrollbar-none -mx-4 px-4 py-2">
          {items.map((it) => (
            <li key={it.id} className="w-32 shrink-0">
              <button
                type="button" onClick={() => onOpen(it.id)} data-testid="ending-soon-item"
                className="neo-card rounded-2xl p-2 w-full text-left"
              >
                <span className="block aspect-square rounded-xl overflow-hidden bg-muted">
                  {!it.image ? (
                    <span className="w-full h-full flex items-center justify-center"><Tag className="w-6 h-6 text-muted-foreground" aria-hidden="true" /></span>
                  ) : it.isVideo ? (
                    <video src={it.image} className="w-full h-full object-cover" muted playsInline preload="metadata" aria-hidden="true" />
                  ) : (
                    <img src={it.image} alt="" className="w-full h-full object-cover" loading="lazy" />
                  )}
                </span>
                <span className="block text-xs font-semibold truncate mt-2">{it.title}</span>
                <span className="block text-sm font-bold tabular-nums">{formatItemPrice(it.display_price)}</span>
                <span className="block text-[11px]"><TimeLeft endsAt={it.ends_at} /></span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};

export default EndingSoon;
