import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { CalendarClock, Check, ChevronLeft, Newspaper, Share2, ShoppingBag } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import ListingDialog from "@/components/ListingDialog";
import { TextPostSlides } from "@/components/text/TextSlideCard";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import type { HangoutRoomRow } from "@/hooks/useHangout";
import { Listing, useSellerListings } from "@/hooks/useListings";
import { EventPost, useEventItems, useEventPost } from "@/hooks/useLiveEvents";
import { MAX_EVENT_ITEMS, eventStartLabel } from "@/lib/liveEvents";
import { formatItemPrice } from "@/lib/shopFeed";

const itemPrice = (item: Listing) =>
  `${item.type === "auction" ? "Auction" : "Buy now"} · ${formatItemPrice(item.price ?? item.current_bid ?? item.starting_bid)}`;

const PostPreview = ({ post }: { post: EventPost }) =>
  post.media_type === "text" && post.text_slides.length ? (
    <TextPostSlides slides={post.text_slides} />
  ) : post.image_url ? (
    post.media_type === "video"
      ? <video src={post.image_url} controls playsInline className="w-full max-h-[50vh] rounded-2xl object-contain bg-black" />
      : <img src={post.image_url} alt={post.caption ?? "The post this event is about"} className="w-full max-h-[50vh] rounded-2xl object-contain" />
  ) : null;

const ItemRow = ({ item, onOpen }: { item: Listing; onOpen: () => void }) => (
  <button
    onClick={onOpen}
    aria-label={`Open ${item.title}`}
    data-testid={`event-item-${item.title}`}
    className="neo-button flex w-full items-center gap-3 rounded-xl p-2 text-left"
  >
    {item.image_url
      ? <img src={item.image_url} alt="" className="h-11 w-11 shrink-0 rounded-lg object-cover" />
      : <span className="h-11 w-11 shrink-0 rounded-lg bg-muted" aria-hidden />}
    <span className="min-w-0 flex-1">
      <span className="block truncate text-sm font-semibold">{item.title}</span>
      <span className="block text-xs text-muted-foreground">{item.status === "active" ? itemPrice(item) : "No longer for sale"}</span>
    </span>
    <span className="text-xs font-semibold text-primary">Open</span>
  </button>
);

/** The host picks which of their items for sale the event features. */
const ItemChooser = ({ roomId, featuredIds }: { roomId: string; featuredIds: string[] }) => {
  const { user } = useAuth();
  const { listings, loading } = useSellerListings(user?.id);
  const { setFeatured, changing } = useEventItems(roomId);
  const forSale = listings.filter((l) => l.status === "active");
  const change = async (id: string, featured: boolean) => {
    try { await setFeatured({ listingId: id, featured }); }
    catch (error: any) { toast.error(error?.message ?? "That didn't work. Please try again."); }
  };
  if (loading) return <p role="status" className="text-xs text-muted-foreground">Loading your items…</p>;
  if (!forSale.length) return <p className="text-xs text-muted-foreground">You have nothing for sale right now.</p>;
  return (
    <div role="group" aria-label="Choose the items to feature" className="max-h-48 space-y-1.5 overflow-y-auto">
      {forSale.map((item) => {
        const picked = featuredIds.includes(item.id);
        return (
          <button
            key={item.id}
            aria-pressed={picked}
            disabled={changing || (!picked && featuredIds.length >= MAX_EVENT_ITEMS)}
            onClick={() => change(item.id, !picked)}
            className={`neo-button flex w-full items-center gap-3 rounded-xl p-2 text-left disabled:opacity-50 ${picked ? "neo-card-inset" : ""}`}
          >
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold">{item.title}</span>
              <span className="block text-xs text-muted-foreground">{itemPrice(item)}</span>
            </span>
            {picked && <Check className="h-4 w-4 shrink-0 text-primary" aria-hidden />}
          </button>
        );
      })}
    </div>
  );
};

const ItemsList = ({ roomId, isHost, onOpen }: { roomId: string; isHost: boolean; onOpen: (id: string) => void }) => {
  const { items, isLoading, isError, refetch } = useEventItems(roomId);
  const [choosing, setChoosing] = useState(false);
  return (
    <div className="space-y-2">
      <div className="space-y-1.5" data-testid="event-items" aria-live="polite">
        {isLoading ? (
          <p role="status" className="text-xs text-muted-foreground">Loading items…</p>
        ) : isError ? (
          <div role="alert" className="space-y-2 text-xs">
            <p>The items couldn't be loaded.</p>
            <button className="action-button px-3 py-1.5" onClick={() => refetch()}>Try again</button>
          </div>
        ) : items.length === 0 ? (
          <p className="text-xs text-muted-foreground">{isHost ? "No items yet. Choose some of your items for sale below." : "The host hasn't added any items yet."}</p>
        ) : items.map((item) => <ItemRow key={item.id} item={item} onOpen={() => onOpen(item.id)} />)}
      </div>
      {isHost && (
        <div className="space-y-2 border-t border-border/50 pt-3">
          <button onClick={() => setChoosing((on) => !on)} aria-expanded={choosing} className="action-button px-3 py-1.5 text-xs">
            {choosing ? "Done choosing" : "Add or remove items"}
          </button>
          {choosing && <ItemChooser roomId={roomId} featuredIds={items.map((i) => i.id)} />}
        </div>
      )}
    </div>
  );
};

interface ChipsProps { roomId: string; room: HangoutRoomRow; isHost: boolean }

/** Inside the broadcast: the post the event is about, and the items people can open without leaving. */
export const LiveEventChips = ({ roomId, room, isHost }: ChipsProps) => {
  const post = useEventPost(room.post_id);
  const { items } = useEventItems(roomId, !!room.post_id);
  const [postOpen, setPostOpen] = useState(false);
  const [itemsOpen, setItemsOpen] = useState(false);
  const [openItem, setOpenItem] = useState<string | null>(null);
  if (!room.post_id) return null;
  const chip = "shrink-0 px-2.5 py-1.5 rounded-full bg-white/10 ring-1 ring-white/10 text-white text-[11px] font-semibold flex items-center gap-1.5";

  return (
    <>
      {post.data && (
        <button onClick={() => setPostOpen(true)} className={chip} data-testid="event-post-chip" aria-label="See the post this event is about">
          {post.data.image_url && post.data.media_type !== "video"
            ? <img src={post.data.image_url} alt="" className="w-4 h-4 rounded object-cover" />
            : <Newspaper className="w-3.5 h-3.5 text-primary" aria-hidden />}
          The post
        </button>
      )}
      {(items.length > 0 || isHost) && (
        <button onClick={() => setItemsOpen(true)} className={chip} data-testid="event-items-chip" aria-label={`Items in this event, ${items.length}`}>
          <ShoppingBag className="w-3.5 h-3.5 text-primary" aria-hidden /> Items · {items.length}
        </button>
      )}

      <Dialog open={postOpen} onOpenChange={setPostOpen}>
        <DialogContent className="neo-card border-0 max-w-md w-[95vw] rounded-3xl p-4 max-h-[85dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>The post this event is about</DialogTitle>
            <DialogDescription>{post.data?.caption || "Shared by the host."}</DialogDescription>
          </DialogHeader>
          {post.data && <PostPreview post={post.data} />}
        </DialogContent>
      </Dialog>

      <Dialog open={itemsOpen} onOpenChange={setItemsOpen}>
        <DialogContent className="neo-card border-0 max-w-md w-[95vw] rounded-3xl p-4 max-h-[85dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Items in this event</DialogTitle>
            <DialogDescription>Open an item to look, bid or buy — the broadcast keeps running behind it.</DialogDescription>
          </DialogHeader>
          <ItemsList roomId={roomId} isHost={isHost} onOpen={setOpenItem} />
        </DialogContent>
      </Dialog>

      <ListingDialog open={!!openItem} onOpenChange={(o) => !o && setOpenItem(null)} listingId={openItem} />
    </>
  );
};

interface LobbyProps {
  roomId: string;
  room: HangoutRoomRow;
  isHost: boolean;
  hostName: string;
  refresh: () => void | Promise<void>;
  onCancel: () => Promise<void>;
}

/** Before a planned event starts: what it is about, when it starts and the items it will feature. */
export const LiveEventLobby = ({ roomId, room, isHost, hostName, refresh, onCancel }: LobbyProps) => {
  const navigate = useNavigate();
  const post = useEventPost(room.post_id);
  const [openItem, setOpenItem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [, setTick] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setTick((n) => n + 1), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const start = async () => {
    setBusy(true);
    const { error } = await supabase
      .from("live_rooms")
      .update({ status: "live", is_live: true, starts_at: new Date().toISOString() })
      .eq("id", roomId);
    if (error) toast.error("The event couldn't be started. Please try again.");
    await refresh();
    setBusy(false);
  };

  const cancel = async () => {
    if (!window.confirm("Cancel this event? People will no longer be able to open it.")) return;
    setBusy(true);
    try { await onCancel(); toast.success("Event cancelled"); navigate("/live"); }
    catch { toast.error("The event couldn't be cancelled. Please try again."); }
    finally { setBusy(false); }
  };

  const share = async () => {
    const url = `${window.location.origin}/live/${roomId}`;
    try {
      if (navigator.share) await navigator.share({ title: room.title, url });
      else { await navigator.clipboard.writeText(url); toast.success("Link copied"); }
    } catch { /* share cancelled */ }
  };

  return (
    <div className="min-h-screen bg-background" data-testid="event-lobby">
      <div className="max-w-md mx-auto p-4 space-y-4">
        <div className="flex items-center justify-between">
          <button onClick={() => navigate("/live")} className="neo-button-icon p-2" aria-label="Back to Live">
            <ChevronLeft className="w-5 h-5" />
          </button>
          <button onClick={share} className="neo-button-icon p-2" aria-label="Share this event">
            <Share2 className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-1">
          <p className="text-[10px] uppercase tracking-wider font-bold text-primary">Live event</p>
          <h1 className="text-xl font-bold">{room.title}</h1>
          <p className="text-sm text-muted-foreground">Hosted by @{hostName}</p>
        </div>

        <div className="neo-card rounded-2xl p-3 flex items-center gap-3" role="status" data-testid="event-start">
          <CalendarClock className="w-5 h-5 text-primary shrink-0" aria-hidden />
          <div className="min-w-0">
            <p className="text-sm font-semibold">{eventStartLabel(room.starts_at)}</p>
            <p className="text-xs text-muted-foreground">
              {new Date(room.starts_at).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
            </p>
          </div>
        </div>

        {post.data && (
          <div className="space-y-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">About this post</h2>
            <PostPreview post={post.data} />
            {post.data.caption && post.data.media_type !== "text" && <p className="text-sm">{post.data.caption}</p>}
          </div>
        )}

        <div className="space-y-2">
          <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Items in this event</h2>
          <ItemsList roomId={roomId} isHost={isHost} onOpen={setOpenItem} />
        </div>

        {isHost ? (
          <div className="space-y-2">
            <button disabled={busy} onClick={start} className="action-button action-button-primary w-full py-2.5 text-sm">Start the event now</button>
            <button disabled={busy} onClick={cancel} className="action-button w-full py-2.5 text-sm text-muted-foreground">Cancel event</button>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            The broadcast opens here as soon as @{hostName} starts it. The chat opens with the broadcast.
          </p>
        )}
      </div>
      <ListingDialog open={!!openItem} onOpenChange={(o) => !o && setOpenItem(null)} listingId={openItem} />
    </div>
  );
};
