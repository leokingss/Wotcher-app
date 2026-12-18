import { signMediaDeep, signedQuery } from "@/lib/mediaUrl";
import { useEffect, useMemo, useState } from "react";
import { Gavel, Tag, Clock, Sparkles, Users, Star, ShoppingBag, Bookmark, ChevronRight } from "lucide-react";
import { Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Listing, LISTING_WITH_IMAGE } from "@/hooks/useListings";
import TimeLeft from "@/components/TimeLeft";
import { useAuth } from "@/hooks/useAuth";
import { useSavedLists } from "@/hooks/useSavedLists";
import SaveButton from "@/components/SaveButton";
import ShopFeed from "@/components/ShopFeed";

const fmt = (n?: number | null) =>
  n == null ? "—" : new Intl.NumberFormat(undefined, { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);

interface Props {
  onOpenListing: (id: string) => void;
}

interface FeaturedSeller {
  seller_id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  avg_rating: number;
  review_count: number;
}

type SectionState<T> = { loading: boolean; data: T[] };

type ForYouItem = { listing: Listing; reason: string };

const STOPWORDS = new Set([
  "the","a","an","and","or","for","with","of","to","in","on","by","new","used",
  "size","pair","set","one","two","brand","item","sale","limited","edition","color",
]);

const tokenize = (s: string | null | undefined): string[] => {
  if (!s) return [];
  return s
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOPWORDS.has(w))
    .slice(0, 6);
};

const ShopView = ({ onOpenListing }: Props) => {
  const { user } = useAuth();
  const { savedIndex, loaded: savedLoaded } = useSavedLists();
  const [endingSoon, setEndingSoon] = useState<SectionState<Listing>>({ loading: true, data: [] });
  const [justListed, setJustListed] = useState<SectionState<Listing>>({ loading: true, data: [] });
  const [fromFollowing, setFromFollowing] = useState<SectionState<Listing>>({ loading: true, data: [] });
  const [featuredSellers, setFeaturedSellers] = useState<SectionState<FeaturedSeller>>({ loading: true, data: [] });
  const [saved, setSaved] = useState<SectionState<Listing>>({ loading: true, data: [] });
  const [forYou, setForYou] = useState<SectionState<ForYouItem>>({ loading: true, data: [] });
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const savedListingIds = useMemo(() => {
    const ids = new Set<string>();
    savedIndex.forEach((_, key) => {
      if (key.startsWith("listing:")) ids.add(key.slice("listing:".length));
    });
    return ids;
  }, [savedIndex]);


  const mapImg = (rows: any[]): Listing[] =>
    (rows ?? []).map((l: any) => ({ ...l, image_url: l.posts?.image_url ?? null })) as Listing[];

  useEffect(() => {
    const nowIso = new Date().toISOString();
    setFailed(false);
    setEndingSoon({ loading: true, data: [] });
    setJustListed({ loading: true, data: [] });

    // Ending soon
    supabase
      .from("listings")
      .select(LISTING_WITH_IMAGE)
      .eq("status", "active")
      .eq("type", "auction")
      .gt("ends_at", nowIso)
      .order("ends_at", { ascending: true })
      .limit(10)
      .then(async ({ data, error }) => { if (error) setFailed(true); setEndingSoon({ loading: false, data: mapImg(await signMediaDeep((data ?? []) as any[])) }); });

    // Just listed
    supabase
      .from("listings")
      .select(LISTING_WITH_IMAGE)
      .eq("status", "active")
      .order("created_at", { ascending: false })
      .limit(10)
      .then(async ({ data, error }) => { if (error) setFailed(true); setJustListed({ loading: false, data: mapImg(await signMediaDeep((data ?? []) as any[])) }); });

    // Featured sellers
    (async () => {
      const { data: featRows } = await supabase
        .from("seller_rating_summary")
        .select("*")
        .gte("review_count", 1)
        .order("avg_rating", { ascending: false })
        .order("review_count", { ascending: false })
        .limit(6);
      const rows = featRows ?? [];
      if (rows.length === 0) {
        setFeaturedSellers({ loading: false, data: [] });
        return;
      }
      const ids = rows.map((r: any) => r.seller_id);
      const { data: profs } = await supabase
        .from("profile_directory")
        .select("id, username, display_name, avatar_url")
        .in("id", ids);
      const pm = new Map((profs ?? []).map((p: any) => [p.id, p]));
      const mapped = rows
        .map((r: any) => {
          const p: any = pm.get(r.seller_id);
          return p
            ? {
                seller_id: r.seller_id,
                username: p.username,
                display_name: p.display_name,
                avatar_url: p.avatar_url,
                avg_rating: Number(r.avg_rating),
                review_count: r.review_count,
              }
            : null;
        })
        .filter(Boolean) as FeaturedSeller[];
      setFeaturedSellers({ loading: false, data: mapped });
    })();
  }, [attempt]);

  useEffect(() => {
    if (!user) {
      setFromFollowing({ loading: false, data: [] });
      return;
    }
    setFromFollowing({ loading: true, data: [] });
    (async () => {
      const followingIds = await supabase
        .from("follows")
        .select("following_id")
        .eq("follower_id", user.id).eq("status", "accepted")
        .then((r) => (r.data ?? []).map((x: any) => x.following_id));
      if (followingIds.length === 0) {
        setFromFollowing({ loading: false, data: [] });
        return;
      }
      const { data } = await supabase
        .from("listings")
        .select(LISTING_WITH_IMAGE)
        .eq("status", "active")
        .in("seller_id", followingIds)
        .order("created_at", { ascending: false })
        .limit(10);
      setFromFollowing({ loading: false, data: mapImg(await signMediaDeep((data ?? []) as any[])) });
    })();
  }, [user?.id]);

  // Saved listings — derived from saved lists across all of the user's lists
  useEffect(() => {
    if (!user) { setSaved({ loading: false, data: [] }); return; }
    if (!savedLoaded) return;
    if (savedListingIds.size === 0) { setSaved({ loading: false, data: [] }); return; }
    setSaved((s) => ({ ...s, loading: true }));
    (async () => {
      const { data } = await supabase
        .from("listings")
        .select(LISTING_WITH_IMAGE)
        .in("id", Array.from(savedListingIds))
        .order("created_at", { ascending: false });
      setSaved({ loading: false, data: mapImg(await signMediaDeep((data ?? []) as any[])) });
    })();
  }, [user?.id, savedLoaded, savedListingIds]);

  // For You — AI-personalized picks based on saves, follows, and interactions
  useEffect(() => {
    if (!user) { setForYou({ loading: false, data: [] }); return; }
    if (!savedLoaded) return;

    let cancelled = false;
    (async () => {
      setForYou({ loading: true, data: [] });

      // Candidate pool: recent active listings
      const { data: candidatesRaw } = await supabase
        .from("listings")
        .select(LISTING_WITH_IMAGE)
        .eq("status", "active")
        .neq("seller_id", user.id)
        .order("created_at", { ascending: false })
        .limit(40);
      const candidates = mapImg(candidatesRaw ?? []);
      if (candidates.length === 0) {
        if (!cancelled) setForYou({ loading: false, data: [] });
        return;
      }

      // Build a lightweight taste profile from saved items + follows
      const savedIds = Array.from(savedListingIds);
      const [{ data: savedRows }, { data: followRows }] = await Promise.all([
        savedIds.length
          ? supabase.from("listings").select("title, seller_id").in("id", savedIds)
          : Promise.resolve({ data: [] as any[] }),
        supabase.from("follows").select("following_id").eq("follower_id", user.id).eq("status", "accepted"),
      ]);

      const likedTagCounts = new Map<string, number>();
      (savedRows ?? []).forEach((l: any) => {
        tokenize(l.title).forEach((t) =>
          likedTagCounts.set(t, (likedTagCounts.get(t) ?? 0) + 1),
        );
      });
      const likedTags = [...likedTagCounts.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 12)
        .map(([t]) => t);
      const followedSellerIds = new Set(
        (followRows ?? []).map((f: any) => f.following_id),
      );

      const candidatePayload = candidates.map((l) => ({
        id: l.id,
        tags: [
          ...tokenize(l.title),
          ...(followedSellerIds.has(l.seller_id) ? ["from-followed-seller"] : []),
          l.type === "auction" ? "auction" : "fixed-price",
        ],
        kind: "listing",
      }));

      const profile = {
        likedTags: likedTags.length ? likedTags : ["from-followed-seller"],
        dislikedTags: [],
        recentInteractions: likedTags.slice(0, 5).map((t) => ({ tag: t, weight: 0.8 })),
        favoriteCategories: ["from-followed-seller"],
        followingStyles: [],
      };

      const { data, error } = await supabase.functions.invoke(
        "personalized-suggestions",
        { body: { profile, candidates: candidatePayload, limit: 8 } },
      );
      if (cancelled) return;
      if (error || !data?.ranked) {
        setForYou({ loading: false, data: [] });
        return;
      }
      const byId = new Map(candidates.map((l) => [l.id, l]));
      const items = (data.ranked as { id: string; reason: string }[])
        .map((r) => {
          const listing = byId.get(r.id);
          return listing ? { listing, reason: r.reason } : null;
        })
        .filter(Boolean) as ForYouItem[];
      setForYou({ loading: false, data: items });
    })();

    return () => { cancelled = true; };
  }, [user?.id, savedLoaded, savedListingIds]);


  const allDone = !endingSoon.loading && !justListed.loading && !fromFollowing.loading && !featuredSellers.loading && !saved.loading;
  const allEmpty =
    allDone &&
    endingSoon.data.length === 0 &&
    justListed.data.length === 0 &&
    fromFollowing.data.length === 0 &&
    featuredSellers.data.length === 0 &&
    saved.data.length === 0;

  if (failed && endingSoon.data.length === 0 && justListed.data.length === 0) {
    return (
      <div role="alert" className="neo-card rounded-2xl p-6 text-center">
        <p className="text-sm text-muted-foreground mb-3">The shop couldn't be loaded.</p>
        <button className="action-button action-button-outline" onClick={() => setAttempt((n) => n + 1)}>Try again</button>
      </div>
    );
  }

  if (allEmpty) {
    return (
      <div className="flex flex-col items-center justify-center text-center py-16 px-6">
        <span className="neo-button-icon w-14 h-14 flex items-center justify-center mb-4">
          <ShoppingBag className="w-6 h-6 text-primary" />
        </span>
        <h3 className="font-semibold text-base mb-1">The shop is quiet</h3>
        <p className="text-sm text-muted-foreground max-w-xs">
          No items for sale yet. Check back soon or list something of your own.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-7 pb-2">
      <Link to="/marketplace" className="neo-button w-full flex items-center justify-between gap-3 rounded-2xl px-4 py-3" data-testid="open-marketplace">
        <span className="text-left">
          <span className="block text-sm font-semibold">Browse the marketplace</span>
          <span className="block text-[11px] text-muted-foreground">Every item and auction, by category and price</span>
        </span>
        <ChevronRight className="w-5 h-5 text-primary shrink-0" />
      </Link>
      {user && (
        <Link to="/seller" className="neo-button w-full flex items-center justify-between gap-3 rounded-2xl px-4 py-3" data-testid="open-seller-dashboard">
          <span className="text-left">
            <span className="block text-sm font-semibold">Seller dashboard</span>
            <span className="block text-[11px] text-muted-foreground">List items, follow bids, send sales and see your earnings</span>
          </span>
          <ChevronRight className="w-5 h-5 text-primary shrink-0" />
        </Link>
      )}
      <ShopFeed onOpenListing={onOpenListing} />
      {user && (
        <Section icon={Sparkles} title="For you" subtitle="AI picks based on your taste & activity">
          {forYou.loading ? (
            <SkeletonRow variant="compact" />
          ) : forYou.data.length === 0 ? (
            <SectionEmpty text="Save and follow more to unlock personalized picks." />
          ) : (
            <HorizontalScroll>
              {forYou.data.map(({ listing, reason }) => (
                <div key={listing.id} className="relative shrink-0">
                  <ListingCard listing={listing} variant="compact" onOpen={() => onOpenListing(listing.id)} />
                  <span
                    title={reason}
                    className="absolute top-2 right-2 neo-button-icon p-1.5 flex items-center justify-center"
                    aria-label={`Why: ${reason}`}
                  >
                    <Sparkles className="w-3 h-3 text-primary" />
                  </span>
                </div>
              ))}
            </HorizontalScroll>
          )}
        </Section>
      )}

      <Section icon={Clock} title="Ending soon" subtitle="Don't miss these auctions">
        {endingSoon.loading ? (
          <SkeletonRow variant="hero" />
        ) : endingSoon.data.length === 0 ? (
          <SectionEmpty text="No live auctions right now." />
        ) : (
          <HorizontalScroll>
            {endingSoon.data.map((l) => (
              <ListingCard key={l.id} listing={l} variant="hero" onOpen={() => onOpenListing(l.id)} />
            ))}
          </HorizontalScroll>
        )}
      </Section>

      <Section icon={Sparkles} title="Just listed" subtitle="Fresh from the marketplace">
        {justListed.loading ? (
          <SkeletonGrid />
        ) : justListed.data.length === 0 ? (
          <SectionEmpty text="Nothing new yet — be the first to list." />
        ) : (
          <div className="grid grid-cols-2 gap-3">
            {justListed.data.slice(0, 6).map((l) => (
              <ListingCard key={l.id} listing={l} variant="grid" onOpen={() => onOpenListing(l.id)} />
            ))}
          </div>
        )}
      </Section>

      <Section icon={Bookmark} title="Saved" subtitle="Listings you've favorited">
        {!user ? (
          <SectionEmpty text="Sign in to save listings you love." />
        ) : saved.loading ? (
          <SkeletonRow variant="compact" />
        ) : saved.data.length === 0 ? (
          <SectionEmpty text="Tap the bookmark on a listing to save it here." />
        ) : (
          <HorizontalScroll>
            {saved.data.map((l) => (
              <ListingCard key={l.id} listing={l} variant="compact" onOpen={() => onOpenListing(l.id)} />
            ))}
          </HorizontalScroll>
        )}
      </Section>

      <Section icon={Users} title="From people you follow" subtitle="Picks from your circle">
        {fromFollowing.loading ? (
          <SkeletonRow variant="compact" />
        ) : fromFollowing.data.length === 0 ? (
          <SectionEmpty
            text={user ? "Follow more sellers to see their listings here." : "Sign in and follow sellers to see picks."}
          />
        ) : (
          <HorizontalScroll>
            {fromFollowing.data.map((l) => (
              <ListingCard key={l.id} listing={l} variant="compact" onOpen={() => onOpenListing(l.id)} />
            ))}
          </HorizontalScroll>
        )}
      </Section>

      <Section icon={Star} title="Featured sellers" subtitle="Top-rated in the community">
        {featuredSellers.loading ? (
          <SkeletonSellers />
        ) : featuredSellers.data.length === 0 ? (
          <SectionEmpty text="No rated sellers yet." />
        ) : (
          <HorizontalScroll>
            {featuredSellers.data.map((s) => (
              <a
                key={s.seller_id}
                href={`/profile/${s.username}`}
                className="shrink-0 w-32 neo-card p-3 rounded-2xl flex flex-col items-center gap-2 transition-transform hover:scale-[1.03]"
              >
                <div className="w-16 h-16 rounded-full overflow-hidden neo-button-icon p-0">
                  {s.avatar_url ? (
                    <img src={s.avatar_url} alt={s.username} className="w-full h-full object-cover rounded-full" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-lg font-bold text-muted-foreground">
                      {s.username[0]?.toUpperCase()}
                    </div>
                  )}
                </div>
                <p className="text-xs font-semibold truncate w-full text-center">@{s.username}</p>
                <div className="flex items-center gap-1 text-[10px] text-muted-foreground">
                  <Star className="w-3 h-3 fill-primary text-primary" />
                  <span className="tabular-nums font-semibold text-foreground">{s.avg_rating.toFixed(1)}</span>
                  <span>· {s.review_count}</span>
                </div>
              </a>
            ))}
          </HorizontalScroll>
        )}
      </Section>
    </div>
  );
};

const Section = ({
  icon: Icon,
  title,
  subtitle,
  children,
}: {
  icon: any;
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) => (
  <section>
    <div className="flex items-center gap-2 mb-3 px-1">
      <span className="neo-button-icon w-8 h-8 flex items-center justify-center">
        <Icon className="w-4 h-4 text-primary" />
      </span>
      <div>
        <h3 className="text-sm font-bold leading-tight">{title}</h3>
        <p className="text-[10px] text-muted-foreground uppercase tracking-wider">{subtitle}</p>
      </div>
    </div>
    {children}
  </section>
);

const HorizontalScroll = ({ children }: { children: React.ReactNode }) => (
  <div className="flex gap-3 overflow-x-auto py-2 -mx-4 px-4 scrollbar-hide snap-x snap-mandatory">
    {children}
  </div>
);

const SectionEmpty = ({ text }: { text: string }) => (
  <div className="neo-card rounded-2xl py-8 px-4 text-center">
    <p className="text-xs text-muted-foreground">{text}</p>
  </div>
);

const Shimmer = ({ className = "" }: { className?: string }) => (
  <div className={`relative overflow-hidden bg-muted/60 ${className}`}>
    <div className="absolute inset-0 -translate-x-full animate-[shimmer_1.4s_infinite] bg-gradient-to-r from-transparent via-foreground/5 to-transparent" />
  </div>
);

const SkeletonRow = ({ variant }: { variant: "hero" | "compact" }) => {
  const widthClass = variant === "hero" ? "w-56" : "w-40";
  const aspect = variant === "compact" ? "aspect-square" : "aspect-[4/5]";
  return (
    <div className="flex gap-3 overflow-hidden -mx-4 px-4 pb-2">
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className={`shrink-0 neo-card p-1.5 rounded-2xl ${widthClass}`}>
          <Shimmer className={`${aspect} rounded-xl`} />
        </div>
      ))}
    </div>
  );
};

const SkeletonGrid = () => (
  <div className="grid grid-cols-2 gap-3">
    {Array.from({ length: 4 }).map((_, i) => (
      <div key={i} className="neo-card p-1.5 rounded-2xl">
        <Shimmer className="aspect-[4/5] rounded-xl" />
      </div>
    ))}
  </div>
);

const SkeletonSellers = () => (
  <div className="flex gap-3 overflow-hidden -mx-4 px-4 pb-2">
    {Array.from({ length: 5 }).map((_, i) => (
      <div key={i} className="shrink-0 w-32 neo-card p-3 rounded-2xl flex flex-col items-center gap-2">
        <Shimmer className="w-16 h-16 rounded-full" />
        <Shimmer className="h-3 w-20 rounded" />
        <Shimmer className="h-2.5 w-12 rounded" />
      </div>
    ))}
  </div>
);

const ListingCard = ({
  listing: l,
  variant,
  onOpen,
}: {
  listing: Listing;
  variant: "hero" | "grid" | "compact";
  onOpen: () => void;
}) => {
  const isAuction = l.type === "auction";
  const display = isAuction ? (l.current_bid ?? l.starting_bid) : l.price;
  const widthClass =
    variant === "hero" ? "w-56 shrink-0 snap-start" :
    variant === "compact" ? "w-40 shrink-0 snap-start" :
    "";
  const aspect = variant === "compact" ? "aspect-square" : "aspect-[4/5]";

  return (
    <div className={`relative ${widthClass}`}>
      <button
        onClick={onOpen}
        className="group relative neo-card p-1.5 rounded-2xl text-left overflow-hidden transition-transform duration-200 hover:scale-[1.02] active:scale-[0.99] w-full"
      >
        <div className={`relative ${aspect} rounded-xl overflow-hidden bg-muted`}>
          {l.image_url ? (
            <img src={l.image_url} alt={l.title} className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-110" />
          ) : (
            <div className="w-full h-full flex items-center justify-center">
              {isAuction ? <Gavel className="w-8 h-8 text-muted-foreground" /> : <Tag className="w-8 h-8 text-muted-foreground" />}
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent" />
          <div className="absolute top-2 left-2 right-2 flex items-center justify-between gap-2">
            <span className={`flex items-center gap-1 px-2 py-1 rounded-full text-[10px] font-semibold backdrop-blur-md ${
              isAuction ? "bg-primary/90 text-primary-foreground" : "bg-background/80 text-foreground"
            }`}>
              {isAuction ? <Gavel className="w-3 h-3" /> : <Tag className="w-3 h-3" />}
              {isAuction ? "AUCTION" : "BUY NOW"}
            </span>
            {isAuction && l.ends_at && (
              <span className="px-2 py-1 rounded-full text-[10px] font-semibold bg-background/80 backdrop-blur-md tabular-nums">
                <TimeLeft endsAt={l.ends_at} startsAt={l.starts_at} compact />
              </span>
            )}
          </div>
          <div className="absolute bottom-0 left-0 right-0 p-3 pr-14 text-white">
            <p className="text-xs font-medium truncate opacity-90">{l.title}</p>
            <p className="text-[9px] uppercase tracking-wider opacity-70 mt-0.5">
              {isAuction ? (l.current_bid ? "Current bid" : "Starting at") : "Price"}
            </p>
            <p className="text-lg font-bold tabular-nums leading-tight">{fmt(display)}</p>
          </div>
        </div>
      </button>
      <SaveButton
        itemType="listing"
        itemId={l.id}
        itemTitle={l.title}
        className="absolute bottom-3.5 right-3.5 w-9 h-9 rounded-full"
        iconClassName="w-4 h-4 text-white"
      />
    </div>
  );
};

export default ShopView;
