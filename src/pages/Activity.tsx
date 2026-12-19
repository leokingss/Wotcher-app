import { LIVE_INVITE_TEXT, liveInvitePath } from "@/lib/liveTogether";
import { PLAYLIST_INVITE_TEXT, playlistInvitePath } from "@/lib/sharedPlaylists";
import { systemNotificationText } from "@/lib/marketNotifications";
import { SAVED_SEARCH_NOTIFICATION_TEXT, savedSearchItemPath } from "@/lib/savedSearches";
import { reminderNotificationText } from "@/lib/auctionReminders";
import { signMediaDeep, signedQuery } from "@/lib/mediaUrl";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useWallet } from "@/hooks/useWallet";
import { formatRelative } from "@/lib/time";
import { Heart, HeartCrack, MessageCircle, UserPlus, Bell, Gavel, Trophy, Tag, Sparkles, Clock, CheckCheck, AtSign, Gift, PartyPopper, Radio, ListMusic } from "lucide-react";
import EmptyState from "@/components/EmptyState";
import ActivityPinnedDrops from "@/components/wallet/ActivityPinnedDrops";
import { useNavigate } from "react-router-dom";

type NType = "playlist_invite" | "live_invite" | "like" | "dislike" | "comment" | "follow" | "mention" | "outbid" | "auction_won" | "item_sold" | "auction_ending" | "auction_opened" | "payout_sent" | "new_listing" | "drop" | "packet";


interface Notif {
  id: string;
  type: NType;
  read: boolean;
  created_at: string;
  post_id: string | null;
  listing_id: string | null;
  metadata: any;
  actor: { id: string; username: string; avatar_url: string | null } | null;
  post: { image_url: string | null } | null;
  listing: { title: string; seller_id: string } | null;
}

const typeIcon: Record<NType, any> = {
  like: Heart,
  dislike: HeartCrack,
  comment: MessageCircle,
  follow: UserPlus,
  mention: AtSign,
  live_invite: Radio,
  playlist_invite: ListMusic,
  outbid: Gavel,
  auction_won: Trophy,
  item_sold: Tag,
  auction_ending: Clock,
  auction_opened: Gavel,
  payout_sent: Tag,
  new_listing: Sparkles,
  drop: Gift,
  packet: PartyPopper,
};

const actionText: Record<NType, string> = {
  like: "liked your photo",
  dislike: "disliked your photo",
  comment: "commented on your photo",
  follow: "started following you",
  mention: "mentioned you in a story",
  live_invite: LIVE_INVITE_TEXT,
  playlist_invite: PLAYLIST_INVITE_TEXT,
  outbid: "outbid you",
  auction_won: "— you won the auction!",
  item_sold: "bought your item",
  auction_ending: "your auction is ending soon",
  auction_opened: "your auction is now open for bids",
  payout_sent: "your payout is on its way",
  new_listing: "posted a new listing",
  drop: "sent you a drop",
  packet: "sent you a red packet",
};


const dayLabel = (iso: string) => {
  const d = new Date(iso);
  const today = new Date();
  const yesterday = new Date(); yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return "Today";
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday";
  return d.toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });
};

type FilterCat = "all" | "social" | "marketplace" | "unread" | "drops";
type TimeRange = "all" | "today" | "week" | "month";

const CATS: { id: FilterCat; label: string }[] = [
  { id: "all", label: "All" },
  { id: "unread", label: "Unread" },
  { id: "social", label: "Social" },
  { id: "marketplace", label: "Marketplace" },
  { id: "drops", label: "Drops & Packets" },
];

const TIMES: { id: TimeRange; label: string }[] = [
  { id: "all", label: "Anytime" },
  { id: "today", label: "Today" },
  { id: "week", label: "This week" },
  { id: "month", label: "This month" },
];

const SOCIAL_TYPES: NType[] = ["like", "dislike", "comment", "follow", "mention", "live_invite", "playlist_invite"];
const MARKET_TYPES: NType[] = ["outbid", "auction_won", "item_sold", "auction_ending", "auction_opened", "payout_sent", "new_listing"];

const Activity = () => {
  const { user, profile } = useAuth();
  const { drops, packets, claimedDropIds } = useWallet();
  const navigate = useNavigate();
  const [notifs, setNotifs] = useState<Notif[]>([]);
  const [cat, setCat] = useState<FilterCat>("all");
  const [time, setTime] = useState<TimeRange>("all");


  const load = async () => {
    if (!user) return;
    const { data } = await supabase
      .from("notifications")
      .select("id, type, read, created_at, post_id, listing_id, metadata, actor:profiles!notifications_actor_id_fkey(id, username, avatar_url), post:posts(image_url), listing:listings(title, seller_id)")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(100);
    setNotifs((await signMediaDeep(data ?? [])) as any);
  };

  const markAllRead = async () => {
    if (!user) return;
    await supabase.from("notifications").update({ read: true }).eq("user_id", user.id).eq("read", false);
    setNotifs((prev) => prev.map((n) => ({ ...n, read: true })));
  };

  useEffect(() => {
    load();
    if (!user) return;
    const ch = supabase
      .channel("notifs-feed")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "notifications", filter: `user_id=eq.${user.id}` },
        () => load()
      )
      .subscribe();
    return () => { supabase.removeChannel(ch); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const username = profile?.username ?? "you";

  const virtualNotifs = useMemo<Notif[]>(() => {
    const items: Notif[] = [];
    const now = Date.now();
    drops.forEach((d) => {
      if (claimedDropIds.includes(d.id)) return;
      items.push({
        id: `drop:${d.id}`,
        type: "drop",
        read: false,
        created_at: new Date(now - 60_000).toISOString(),
        post_id: null,
        listing_id: null,
        metadata: { dropId: d.id, title: d.title },
        actor: { id: d.creator, username: d.creator, avatar_url: d.creatorAvatar },
        post: null,
        listing: null,
      });
    });
    packets.forEach((p) => {
      const remaining = p.shares.filter((s) => !s.claimedBy).length;
      if (remaining === 0) return;
      if (p.shares.some((s) => s.claimedBy === username)) return;
      items.push({
        id: `packet:${p.id}`,
        type: "packet",
        read: false,
        created_at: new Date(p.createdAt).toISOString(),
        post_id: null,
        listing_id: null,
        metadata: { packetId: p.id, greeting: p.greeting, pool: p.pool, remaining },
        actor: { id: p.creator, username: p.creator, avatar_url: p.creatorAvatar },
        post: null,
        listing: null,
      });
    });
    return items;
  }, [drops, packets, claimedDropIds, username]);

  const filtered = useMemo(() => {
    const now = Date.now();
    const cutoff: Record<TimeRange, number> = {
      all: 0,
      today: 24 * 60 * 60 * 1000,
      week: 7 * 24 * 60 * 60 * 1000,
      month: 30 * 24 * 60 * 60 * 1000,
    };
    const all = [...virtualNotifs, ...notifs].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
    return all.filter((n) => {
      if (cat === "unread" && n.read) return false;
      if (cat === "social" && !SOCIAL_TYPES.includes(n.type)) return false;
      if (cat === "marketplace" && !MARKET_TYPES.includes(n.type)) return false;
      if (cat === "drops" && n.type !== "drop" && n.type !== "packet") return false;
      if (time !== "all" && now - new Date(n.created_at).getTime() > cutoff[time]) return false;
      return true;
    });
  }, [notifs, virtualNotifs, cat, time]);


  const grouped = useMemo(() => {
    const map = new Map<string, Notif[]>();
    filtered.forEach((n) => {
      const k = dayLabel(n.created_at);
      if (!map.has(k)) map.set(k, []);
      map.get(k)!.push(n);
    });
    return Array.from(map.entries());
  }, [filtered]);

  const toggleRead = async (e: React.MouseEvent, n: Notif) => {
    e.stopPropagation();
    if (n.id.startsWith("drop:") || n.id.startsWith("packet:")) return;
    const next = !n.read;
    setNotifs((prev) => prev.map((x) => (x.id === n.id ? { ...x, read: next } : x)));
    await supabase.from("notifications").update({ read: next }).eq("id", n.id);
  };

  const handleClick = async (n: Notif) => {
    if (n.type === "drop" || n.type === "packet") {
      navigate("/wallet");
      return;
    }
    if (!n.read) {
      await supabase.from("notifications").update({ read: true }).eq("id", n.id);
    }
    if (n.metadata?.saved_search && n.listing_id) {
      navigate(savedSearchItemPath(n.listing_id));
      return;
    }
    if (n.listing_id && n.listing?.seller_id) {
      const { data: p } = await supabase.from("profiles").select("username").eq("id", n.listing.seller_id).maybeSingle();
      if (p?.username) navigate(`/profile/${p.username}?tab=shop`);
      return;
    }
    if (n.type === "live_invite" && liveInvitePath(n.metadata)) {
      navigate(liveInvitePath(n.metadata)!);
      return;
    }
    if (n.type === "playlist_invite" && playlistInvitePath(n.metadata)) {
      navigate(playlistInvitePath(n.metadata)!);
      return;
    }
    if ((n.type === "follow" || n.type === "mention") && n.actor?.username) {
      navigate(`/profile/${n.actor.username}`);
      return;
    }
    if (n.post_id && n.actor?.username) {
      navigate(`/profile/${n.actor.username}`);
    }
  };


  const unread = notifs.filter((n) => !n.read).length;

  return (
    <div className="min-h-screen bg-background pb-24">
      <header className="sticky top-0 z-50 bg-background/90 backdrop-blur-md">
        <div className="max-w-lg mx-auto px-4 h-14 flex items-center justify-between">
          <h1 className="font-semibold text-lg">Activity</h1>
          {unread > 0 && (
            <button
              onClick={markAllRead}
              className="neo-button px-3 py-1.5 rounded-full text-xs flex items-center gap-1.5 text-primary"
            >
              <CheckCheck className="w-3.5 h-3.5" /> Mark all read
            </button>
          )}
        </div>
      </header>

      <div className="max-w-lg mx-auto px-4 pt-2 space-y-2">
        <div className="flex gap-2 overflow-x-auto py-2 -mx-2 px-2 scrollbar-none" data-tour="activity-feed">
          {CATS.map((c) => {
            const count = c.id === "unread" ? unread : undefined;
            const active = cat === c.id;
            return (
              <button
                key={c.id}
                onClick={() => setCat(c.id)}
                className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-medium transition-all ${active ? "neo-button-icon text-primary" : "neo-card text-muted-foreground"}`}
              >
                {c.label}{count !== undefined && count > 0 ? ` · ${count}` : ""}
              </button>
            );
          })}
        </div>
        <div className="flex gap-2 overflow-x-auto py-2 -mx-2 px-2 scrollbar-none">
          {TIMES.map((t) => {
            const active = time === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setTime(t.id)}
                className={`shrink-0 px-3 py-1 rounded-full text-[11px] transition-all ${active ? "neo-button-icon text-foreground" : "text-muted-foreground"}`}
              >
                {t.label}
              </button>
            );
          })}
        </div>
        {(cat === "drops" || cat === "all") && <ActivityPinnedDrops />}
      </div>



      <div className="max-w-lg mx-auto px-4 pt-3">
        {notifs.length === 0 && virtualNotifs.length === 0 ? (
          <EmptyState icon={Bell} title="No activity yet" description="Likes, comments, follows, drops and packets will show up here." />
        ) : filtered.length === 0 ? (
          <EmptyState icon={Bell} title="Nothing here" description="No notifications match these filters." />
        ) : (
          <div className="space-y-6 pt-2">
            {grouped.map(([day, items]) => (
              <div key={day}>
                <h2 className="text-xs uppercase tracking-wider text-muted-foreground font-semibold mb-2 px-1">{day}</h2>
                <div className="space-y-2">
                  {items.map((n) => {
                    const Icon = typeIcon[n.type] ?? Bell;
                    const isMarketplace = MARKET_TYPES.includes(n.type);
                    const isDropOrPacket = n.type === "drop" || n.type === "packet";
                    return (
                      <div
                        key={n.id}
                        onClick={() => handleClick(n)}
                        className={`w-full text-left neo-card flex items-center gap-3 p-3 rounded-2xl transition-all hover:scale-[1.01] cursor-pointer ${!n.read ? "ring-1 ring-primary/30" : ""}`}
                      >
                        <div className="neo-button-icon p-0.5 relative shrink-0">
                          <img
                            src={n.actor?.avatar_url || `https://api.dicebear.com/7.x/initials/svg?seed=${n.actor?.username ?? "system"}`}
                            alt={n.actor?.username ?? ""}
                            className="w-11 h-11 rounded-full object-cover"
                          />
                          <div className={`absolute -bottom-1 -right-1 bg-background border border-border p-1 rounded-full ${isMarketplace || isDropOrPacket ? "text-primary" : ""}`}>
                            <Icon className={`w-3 h-3 ${n.type === "dislike" ? "text-destructive" : "text-primary"}`} />
                          </div>
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm">
                            {!systemNotificationText(n.type, n.metadata) && (<>
                            <button onClick={() => n.actor?.username && navigate(`/profile/${n.actor.username}`)} className="font-semibold hover:underline">
                              @{n.actor?.username ?? "someone"}
                            </button>{" "}
                            </>)}
                            <button type="button" className="text-muted-foreground text-left inline">{systemNotificationText(n.type, n.metadata) ?? (n.metadata?.reminder ? reminderNotificationText(n.metadata.minutes_before, n.metadata.reminder_kind) : n.metadata?.saved_search ? SAVED_SEARCH_NOTIFICATION_TEXT : actionText[n.type])}</button>
                            {n.listing?.title && (
                              <span className="text-foreground font-medium"> · {n.listing.title}</span>
                            )}
                            {n.type === "drop" && n.metadata?.title && (
                              <span className="text-foreground font-medium"> · {n.metadata.title}</span>
                            )}
                            {n.type === "packet" && n.metadata?.pool != null && (
                              <span className="text-primary font-semibold"> · £{Number(n.metadata.pool).toFixed(2)}</span>
                            )}
                            {n.metadata?.amount && (n.type === "outbid") && (
                              <span className="text-primary font-semibold"> (${Number(n.metadata.amount).toFixed(2)})</span>
                            )}
                          </p>
                          <p className="text-xs text-muted-foreground">{formatRelative(n.created_at)}</p>
                        </div>
                        {!isDropOrPacket && (
                          <button
                            onClick={(e) => toggleRead(e, n)}
                            aria-label={n.read ? "Mark as unread" : "Mark as read"}
                            className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 bg-secondary hover:bg-secondary/80 transition-colors"
                          >
                            {n.read ? (
                              <span className="block w-2 h-2 rounded-full bg-muted-foreground/40" />
                            ) : (
                              <span className="block w-2 h-2 rounded-full bg-primary shadow-[0_0_6px_hsl(var(--primary)/0.6)]" />
                            )}
                          </button>
                        )}
                        {n.post?.image_url && (

                          <img src={n.post.image_url} alt="" className="w-11 h-11 rounded-lg object-cover shrink-0" />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

    </div>
  );
};

export default Activity;
