import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronLeft, ChevronRight, ShoppingBag, Tag } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { LISTING_COLUMNS } from "@/hooks/useListings";
import { signMediaDeep } from "@/lib/mediaUrl";
import { formatItemPrice, itemPhotos, mayHaveMore, SHOP_PAGE_SIZE } from "@/lib/shopFeed";
import SaveButton from "@/components/SaveButton";

interface FeedItem {
  id: string;
  seller_id: string;
  title: string;
  description: string | null;
  price: number | null;
  fulfillment?: "shipping" | "pickup";
  photos: string[];
  isVideo: boolean;
  seller?: { username: string; display_name: string | null; avatar_url: string | null };
}

const SELECT = `${LISTING_COLUMNS}, posts:post_id(image_url, extra_images, media_type)`;

/** Newest items with a fixed price that can be bought right now. */
const ShopFeed = ({ onOpenListing }: { onOpenListing: (id: string) => void }) => {
  const { user } = useAuth();
  const [items, setItems] = useState<FeedItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [more, setMore] = useState(false);
  const [failed, setFailed] = useState(false);

  const loadPage = useCallback(async (offset: number) => {
    const { data, error } = await supabase
      .from("listings")
      .select(SELECT)
      .eq("status", "active")
      .eq("type", "fixed")
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(offset, offset + SHOP_PAGE_SIZE - 1);
    if (error) throw error;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const rows = (await signMediaDeep((data ?? []) as any[])) as any[];
    const sellerIds = [...new Set(rows.map((r) => r.seller_id as string))];
    const { data: profs } = sellerIds.length
      ? await supabase.from("profile_directory").select("id, username, display_name, avatar_url").in("id", sellerIds)
      : { data: [] };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const byId = new Map(((await signMediaDeep(profs ?? [])) as any[]).map((p) => [p.id, p]));
    return rows.map((r): FeedItem => ({
      id: r.id,
      seller_id: r.seller_id,
      title: r.title,
      description: r.description,
      price: r.price,
      fulfillment: r.fulfillment,
      photos: itemPhotos(r.posts?.image_url, r.posts?.extra_images),
      isVideo: r.posts?.media_type === "video",
      seller: byId.get(r.seller_id),
    }));
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    loadPage(0)
      .then((page) => { if (active) { setItems(page); setMore(mayHaveMore(page.length)); setFailed(false); } })
      .catch(() => { if (active) setFailed(true); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [loadPage]);

  const showMore = async () => {
    setLoadingMore(true);
    try {
      const page = await loadPage(items.length);
      setItems((prev) => [...prev, ...page.filter((p) => !prev.some((x) => x.id === p.id))]);
      setMore(mayHaveMore(page.length));
    } catch {
      setFailed(true);
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <section data-testid="shop-feed">
      <div className="flex items-center gap-2 mb-3 px-1">
        <span className="neo-button-icon w-8 h-8 flex items-center justify-center">
          <ShoppingBag className="w-4 h-4 text-primary" />
        </span>
        <div>
          <h3 className="text-sm font-bold leading-tight">Shop feed</h3>
          <p className="text-[10px] text-muted-foreground uppercase tracking-wider">Items you can buy now</p>
        </div>
      </div>

      {loading ? (
        <div className="neo-card rounded-2xl p-1.5"><div className="aspect-square rounded-xl bg-muted/60 animate-pulse" /></div>
      ) : failed && items.length === 0 ? (
        <div className="neo-card rounded-2xl py-8 px-4 text-center">
          <p className="text-xs text-muted-foreground">The shop feed couldn't be loaded. Please try again.</p>
        </div>
      ) : items.length === 0 ? (
        <div className="neo-card rounded-2xl py-8 px-4 text-center" data-testid="shop-feed-empty">
          <p className="text-xs text-muted-foreground">Nothing for sale yet. Tap + to post the first item.</p>
        </div>
      ) : (
        <div className="space-y-5">
          {items.map((item) => (
            <FeedCard key={item.id} item={item} own={user?.id === item.seller_id} onOpen={() => onOpenListing(item.id)} />
          ))}
          {more && (
            <button
              onClick={showMore}
              disabled={loadingMore}
              className="neo-button w-full py-3 rounded-xl text-sm font-medium"
            >
              {loadingMore ? "Loading…" : "Show more"}
            </button>
          )}
        </div>
      )}
    </section>
  );
};

const FeedCard = ({ item, own, onOpen }: { item: FeedItem; own: boolean; onOpen: () => void }) => {
  const [slide, setSlide] = useState(0);
  const count = item.photos.length;
  const current = item.photos[Math.min(slide, Math.max(count - 1, 0))];

  return (
    <article className="neo-card rounded-3xl p-3" data-testid="shop-item">
      {item.seller && (
        <Link to={`/profile/${item.seller.username}`} className="flex items-center gap-2 mb-3 px-1">
          <span className="neo-button-icon w-8 h-8 rounded-full overflow-hidden flex items-center justify-center p-0">
            {item.seller.avatar_url ? (
              <img src={item.seller.avatar_url} alt="" className="w-full h-full object-cover rounded-full" />
            ) : (
              <span className="text-xs font-bold text-muted-foreground">{item.seller.username[0]?.toUpperCase()}</span>
            )}
          </span>
          <span className="text-xs font-semibold truncate">@{item.seller.username}</span>
        </Link>
      )}

      <div className="relative aspect-square rounded-2xl overflow-hidden bg-muted">
        {!current ? (
          <div className="w-full h-full flex items-center justify-center">
            <Tag className="w-10 h-10 text-muted-foreground" />
          </div>
        ) : item.isVideo && slide === 0 ? (
          <video src={current} className="w-full h-full object-cover" controls muted playsInline />
        ) : (
          <img
            src={current}
            alt={count > 1 ? `${item.title} — photo ${slide + 1} of ${count}` : item.title}
            className="w-full h-full object-cover"
            loading="lazy"
          />
        )}

        {count > 1 && (
          <>
            {slide > 0 && (
              <button
                aria-label="Previous photo"
                onClick={() => setSlide((s) => s - 1)}
                className="absolute left-2 top-1/2 -translate-y-1/2 neo-button-icon p-2 bg-background/80 backdrop-blur-sm"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            )}
            {slide < count - 1 && (
              <button
                aria-label="Next photo"
                onClick={() => setSlide((s) => s + 1)}
                className="absolute right-2 top-1/2 -translate-y-1/2 neo-button-icon p-2 bg-background/80 backdrop-blur-sm"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            )}
            <span
              data-testid="photo-count"
              className="absolute top-3 right-3 px-2 py-1 rounded-full text-[10px] font-semibold bg-background/80 backdrop-blur-md tabular-nums"
            >
              {slide + 1} / {count}
            </span>
          </>
        )}

        <SaveButton
          itemType="listing"
          itemId={item.id}
          itemTitle={item.title}
          className="absolute bottom-3 right-3 w-9 h-9 rounded-full"
          iconClassName="w-4 h-4 text-white"
        />
      </div>

      <div className="flex items-start justify-between gap-3 mt-3 px-1">
        <div className="min-w-0">
          <h4 className="text-sm font-semibold truncate">{item.title}</h4>
          {item.description && (
            <p className="text-xs text-muted-foreground line-clamp-2 mt-0.5">{item.description}</p>
          )}
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground mt-1">
            {item.fulfillment === "pickup" ? "Local pickup" : "Ships to you"}
          </p>
        </div>
        <p className="text-lg font-bold tabular-nums shrink-0" data-testid="shop-item-price">{formatItemPrice(item.price)}</p>
      </div>

      <button
        onClick={onOpen}
        className="action-button action-button-primary w-full flex items-center justify-center gap-2 mt-3"
      >
        {own ? (
          <>View your item</>
        ) : (
          <><ShoppingBag className="w-5 h-5" /> Buy now</>
        )}
      </button>
    </article>
  );
};

export default ShopFeed;
