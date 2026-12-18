import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { Radio, X, Gavel, Headphones, Users, ChevronLeft, Lock, Unlock, Check, Video } from "lucide-react";
import { LIVE_TOGETHER_NAME, MAX_LIVE_TOGETHER_GUESTS, MAX_LIVE_TOGETHER_VIEWERS } from "@/lib/liveTogether";
import { useLive } from "@/hooks/useLiveStore";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import type { LiveKind } from "@/data/mockLive";
import { useSellerListings } from "@/hooks/useListings";
import { isAuctionRoomOpen } from "@/lib/liveAuction";
import { formatItemPrice } from "@/lib/shopFeed";

interface Props { open: boolean; onOpenChange: (o: boolean) => void; initialKind?: LiveKind | null; }

type TypeOption = {
  kind: LiveKind;
  label: string;
  desc: string;
  Icon: typeof Gavel;
  accent: string;
};

const TYPES: TypeOption[] = [
  { kind: "auction", label: "Auction", desc: "Take one of your auctions live for bidders", Icon: Gavel, accent: "text-destructive" },
  { kind: "sync", label: "Listening Party", desc: "Spin tracks together in sync", Icon: Headphones, accent: "text-primary" },
  { kind: "broadcast", label: LIVE_TOGETHER_NAME, desc: "Broadcast with friends on camera and a live audience", Icon: Video, accent: "text-destructive" },
  { kind: "together", label: "Hang Out", desc: "Casual live room with your circle", Icon: Users, accent: "text-foreground" },
];

const GoLiveDialog = ({ open, onOpenChange, initialKind = null }: Props) => {
  const { addRoom, refreshRooms } = useLive();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [kind, setKind] = useState<LiveKind | null>(initialKind);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [minutes, setMinutes] = useState("15");
  const [autoJoin, setAutoJoin] = useState(false);
  // A live auction is always one of the seller's own running auctions.
  const [listingId, setListingId] = useState<string | null>(null);
  const { listings: myListings, loading: listingsLoading } = useSellerListings(open && kind === "auction" ? user?.id : null);
  const myAuctions = myListings.filter((l) => l.type === "auction" && isAuctionRoomOpen("live", l));
  const chosen = myAuctions.find((l) => l.id === listingId) ?? (myAuctions.length === 1 ? myAuctions[0] : null);

  const reset = () => {
    setKind(initialKind);
    setTitle("");
    setDescription("");
    setMinutes("15");
    setAutoJoin(false);
    setListingId(null);
  };

  const handleClose = (o: boolean) => {
    if (!o) reset();
    onOpenChange(o);
  };

  const start = async () => {
    if (!kind) return;
    // Hang Out is a real room: other members connect by camera and microphone.
    if (kind === "together") {
      if (!user) {
        toast.error("Sign in to start a Hang Out");
        navigate("/auth");
        return;
      }
      const { data, error } = await supabase
        .from("live_rooms")
        .insert({ host_id: user.id, kind: "together", title: title.trim() || "Hang Out", auto_join: autoJoin })
        .select("id")
        .single();
      if (error || !data) {
        toast.error("Couldn't start the Hang Out. Please try again.");
        return;
      }
      handleClose(false);
      refreshRooms();
      navigate(`/live/${data.id}`);
      return;
    }
    // Go Live Together is a real broadcast: the host invites friends on camera once inside.
    if (kind === "broadcast") {
      if (!user) {
        toast.error("Sign in to go live");
        navigate("/auth");
        return;
      }
      const { data, error } = await supabase
        .from("live_rooms")
        .insert({ host_id: user.id, kind: "broadcast", title: title.trim().slice(0, 80) || "Live Together" })
        .select("id")
        .single();
      if (error || !data) {
        toast.error("Couldn't start the broadcast. Please try again.");
        return;
      }
      handleClose(false);
      refreshRooms();
      navigate(`/live/${data.id}`);
      return;
    }
    // A listening party is saved before anyone joins; the host picks a real song inside.
    if (kind === "sync") {
      if (!user) {
        toast.error("Sign in to start a listening party");
        navigate("/auth");
        return;
      }
      const mins = Math.max(1, Math.min(240, parseInt(minutes) || 45));
      const { data, error } = await supabase
        .from("live_rooms")
        .insert({
          host_id: user.id,
          kind: "sync",
          title: title.trim() || "Listening Party",
          description: description.trim() || null,
          auto_join: autoJoin,
          ends_at: new Date(Date.now() + mins * 60_000).toISOString(),
        })
        .select("id")
        .single();
      if (error || !data) {
        toast.error("Couldn't start the listening party. Please try again.");
        return;
      }
      handleClose(false);
      refreshRooms();
      navigate(`/live/${data.id}`);
      return;
    }
    // A live auction is a real room on the seller's own auction: bids go to that item.
    if (kind === "auction") {
      if (!user) {
        toast.error("Sign in to go live");
        navigate("/auth");
        return;
      }
      if (!chosen) {
        toast.error("Choose the auction to take live");
        return;
      }
      const { data: existing } = await supabase
        .from("live_rooms")
        .select("id")
        .eq("listing_id", chosen.id)
        .eq("status", "live")
        .maybeSingle();
      let roomId = existing?.id;
      if (!roomId) {
        const { data, error } = await supabase
          .from("live_rooms")
          .insert({ host_id: user.id, kind: "auction", listing_id: chosen.id, title: title.trim() || chosen.title })
          .select("id")
          .single();
        if (error || !data) {
          toast.error("Couldn't start the live auction. Please try again.");
          return;
        }
        roomId = data.id;
      }
      handleClose(false);
      refreshRooms();
      navigate(`/live/${roomId}`);
      return;
    }
    if (!title.trim()) {
      toast.error("Add a stream title");
      return;
    }
    const host = {
      id: user?.id ?? "you",
      name: user?.user_metadata?.username ?? "you",
      avatar: `https://api.dicebear.com/7.x/avataaars/svg?seed=${user?.id ?? "you"}`,
      verified: true,
    };

    const id = `live-${Math.random().toString(36).slice(2, 8)}`;
    const mins = parseInt(minutes) || 15;
    addRoom({
      id,
      kind,
      title: title.trim(),
      host,
      cover: "https://images.unsplash.com/photo-1493225457124-a3eb161ffa5f?w=900&h=1200&fit=crop",
      viewers: 1,
      bidders: 0,
      endsAt: new Date(Date.now() + mins * 60_000).toISOString(),
      bidders_avatars: [],
      autoJoin: undefined,
      description: description.trim() || undefined,
    });
    handleClose(false);
    toast.success("You're live!");
    navigate(`/live/${id}`);
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="neo-card border-0 max-w-md w-[95vw] p-0 rounded-3xl overflow-hidden">
        <DialogHeader className="px-4 py-3 border-b border-border/50">
          <div className="flex items-center justify-between">
            {kind ? (
              <button onClick={() => setKind(null)} className="neo-button-icon p-2" aria-label="Back">
                <ChevronLeft className="w-5 h-5" />
              </button>
            ) : (
              <button onClick={() => handleClose(false)} className="neo-button-icon p-2" aria-label="Close">
                <X className="w-5 h-5" />
              </button>
            )}
            <DialogTitle className="flex items-center gap-2 font-semibold">
              <Radio className="w-4 h-4 text-destructive" />
              {kind ? TYPES.find((t) => t.kind === kind)?.label : "Go Live"}
            </DialogTitle>
            {kind ? (
              <button onClick={start} className="action-button action-button-primary py-1.5">Start</button>
            ) : (
              <span className="w-9" />
            )}
          </div>
        </DialogHeader>

        {!kind ? (
          <div className="p-4 space-y-3">
            <p className="text-xs text-muted-foreground px-1">Pick how you want to go live</p>
            {TYPES.map(({ kind: k, label, desc, Icon, accent }) => (
              <button
                key={k}
                onClick={() => setKind(k)}
                className="w-full neo-card-inset rounded-2xl p-4 flex items-center gap-3 text-left hover:translate-y-[-1px] transition-transform"
              >
                <div className="neo-button-icon p-3 shrink-0">
                  <Icon className={`w-5 h-5 ${accent}`} />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold">{label}</p>
                  <p className="text-[11px] text-muted-foreground truncate">{desc}</p>
                </div>
              </button>
            ))}
          </div>
        ) : (
          <div className="p-4 space-y-3">
            {kind !== "together" && (
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={kind === "auction" || kind === "broadcast" ? "Stream title (optional)" : "Stream title"}
                aria-label="Stream title"
                maxLength={80}
                className="w-full neo-card-inset rounded-lg px-3 py-2.5 bg-transparent outline-none text-sm"
              />
            )}
            {kind === "sync" && (
              <div>
                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Description (optional, but required to appear in search)"
                  rows={2}
                  maxLength={200}
                  className="w-full neo-card-inset rounded-lg px-3 py-2.5 bg-transparent outline-none text-sm resize-none"
                />
                <p className="text-[10px] text-muted-foreground mt-1 px-1">
                  {description.trim()
                    ? `${description.length}/200 — searchable`
                    : "Without a description, your live won't show up in search."}
                </p>
              </div>
            )}
            {kind === "auction" && (
              <div className="space-y-2" data-testid="live-auction-picker">
                <p className="text-[11px] uppercase tracking-wide text-muted-foreground font-semibold">Auction to take live</p>
                {listingsLoading ? (
                  <p className="text-xs text-muted-foreground">Loading your auctions…</p>
                ) : myAuctions.length === 0 ? (
                  <div className="neo-card-inset rounded-2xl p-4 text-center space-y-3">
                    <p className="text-xs text-muted-foreground">You have no running auction. List an item as an auction first, then take it live.</p>
                    <button
                      type="button"
                      onClick={() => { handleClose(false); navigate("/seller"); }}
                      className="action-button action-button-primary py-1.5 text-xs"
                    >
                      Open Seller dashboard
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2 max-h-64 overflow-y-auto">
                    {myAuctions.map((l) => {
                      const picked = chosen?.id === l.id;
                      return (
                        <button
                          key={l.id}
                          type="button"
                          aria-pressed={picked}
                          onClick={() => setListingId(l.id)}
                          className={`w-full rounded-2xl p-2.5 flex items-center gap-3 text-left ${picked ? "neo-card-inset" : "neo-card"}`}
                        >
                          {l.image_url ? (
                            <img src={l.image_url} alt="" className="w-11 h-11 rounded-lg object-cover shrink-0" />
                          ) : (
                            <div className="w-11 h-11 rounded-lg neo-card-inset shrink-0 flex items-center justify-center">
                              <Gavel className="w-4 h-4 text-muted-foreground" />
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold truncate">{l.title}</p>
                            <p className="text-[11px] text-muted-foreground tabular-nums">
                              {l.current_bid != null ? `Current bid ${formatItemPrice(l.current_bid)}` : `Starts at ${formatItemPrice(l.starting_bid)}`}
                            </p>
                          </div>
                          {picked && <Check className="w-4 h-4 text-primary shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                )}
                <p className="text-[11px] text-muted-foreground">
                  The price, bids and countdown in the room are the item's own. Ending the live does not end the auction.
                </p>
              </div>
            )}
            {kind === "broadcast" && (
              <p className="text-xs text-muted-foreground px-1" data-testid="live-together-intro">
                You go live first, then bring up to {MAX_LIVE_TOGETHER_GUESTS} guests on camera: invite friends, or admit members
                from the waiting room. Every camera shows in one shared view, and up to {MAX_LIVE_TOGETHER_VIEWERS} other
                members can watch and chat.
              </p>
            )}
            {kind !== "auction" && kind !== "broadcast" && (
              <>
                <div>
                  <p className="text-[11px] uppercase tracking-wide text-muted-foreground font-semibold mb-1">Duration (min)</p>
                  <input
                    type="number"
                    value={minutes}
                    onChange={(e) => setMinutes(e.target.value)}
                    className="w-full neo-card-inset rounded-lg px-3 py-2 bg-transparent outline-none text-sm"
                  />
                </div>
                {(kind === "together" || kind === "sync") && (
                  <div className="neo-card-inset rounded-xl p-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      {autoJoin ? (
                        <Unlock className="w-4 h-4 text-primary shrink-0" />
                      ) : (
                        <Lock className="w-4 h-4 text-muted-foreground shrink-0" />
                      )}
                      <div>
                        <p className="text-sm font-semibold">{autoJoin ? "Open room" : "Approve guests"}</p>
                        <p className="text-[11px] text-muted-foreground">
                          {autoJoin
                            ? "Anyone can jump in automatically"
                            : "You accept or decline every request"}
                        </p>
                      </div>
                    </div>
                    <Switch
                      checked={autoJoin}
                      onCheckedChange={setAutoJoin}
                      aria-label="Allow auto-join"
                    />
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default GoLiveDialog;
