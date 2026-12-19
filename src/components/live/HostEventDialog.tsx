import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { CalendarClock, Check, Radio } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAuth } from "@/hooks/useAuth";
import { useSellerListings } from "@/hooks/useListings";
import { createLiveEvent } from "@/hooks/useLiveEvents";
import { EVENT_TITLE_MAX, MAX_EVENT_ITEMS, eventStartProblem, eventTitle, toggleEventItem } from "@/lib/liveEvents";
import { formatItemPrice } from "@/lib/shopFeed";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  post: { id: string; caption: string | null; text: string | null };
}

/** datetime-local wants local time without a zone. */
const localInputValue = (date: Date) => {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

/** The host plans a live event around one of their posts and picks the items people can open. */
const HostEventDialog = ({ open, onOpenChange, post }: Props) => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const client = useQueryClient();
  const [title, setTitle] = useState("");
  const [when, setWhen] = useState<"now" | "later">("now");
  const [startsAt, setStartsAt] = useState("");
  const [chosen, setChosen] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const { listings, loading } = useSellerListings(open ? user?.id : null);
  const forSale = listings.filter((l) => l.status === "active");

  useEffect(() => {
    if (!open) return;
    setTitle("");
    setWhen("now");
    setStartsAt(localInputValue(new Date(Date.now() + 60 * 60 * 1000)));
    setChosen([]);
  }, [open]);

  const problem = when === "later" ? eventStartProblem(startsAt) : null;

  const save = async () => {
    if (!user || problem) return;
    setSaving(true);
    try {
      const roomId = await createLiveEvent({
        hostId: user.id,
        postId: post.id,
        title: eventTitle(title, post.caption || post.text),
        startsAt: when === "later" ? new Date(startsAt).toISOString() : null,
        listingIds: chosen,
      });
      await client.invalidateQueries({ queryKey: ["live-events"] });
      onOpenChange(false);
      toast.success(when === "later" ? "Your event is planned" : "Your event is live");
      navigate(`/live/${roomId}`);
    } catch (error: any) {
      toast.error(error?.message ?? "The event couldn't be saved. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="neo-card border-0 max-w-md w-[95vw] rounded-3xl p-4 max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Host a live event</DialogTitle>
          <DialogDescription>
            Go live about this post with friends on camera, a shared chat and items people can open while they watch.
          </DialogDescription>
        </DialogHeader>

        <label className="block space-y-1">
          <span className="text-xs font-semibold">Event name</span>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={EVENT_TITLE_MAX}
            placeholder={eventTitle("", post.caption || post.text)}
            className="neo-input w-full px-3 py-2 text-sm"
          />
        </label>

        <div className="space-y-2">
          <p className="text-xs font-semibold" id="event-when">When</p>
          <div role="group" aria-labelledby="event-when" className="grid grid-cols-2 gap-2">
            <button type="button" aria-pressed={when === "now"} onClick={() => setWhen("now")}
              className={`neo-button flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-sm font-semibold ${when === "now" ? "neo-button-active text-primary" : ""}`}>
              <Radio className="h-4 w-4" aria-hidden /> Go live now
            </button>
            <button type="button" aria-pressed={when === "later"} onClick={() => setWhen("later")}
              className={`neo-button flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-sm font-semibold ${when === "later" ? "neo-button-active text-primary" : ""}`}>
              <CalendarClock className="h-4 w-4" aria-hidden /> Plan for later
            </button>
          </div>
          {when === "later" && (
            <label className="block space-y-1">
              <span className="text-xs text-muted-foreground">Start time</span>
              <input
                type="datetime-local"
                value={startsAt}
                onChange={(e) => setStartsAt(e.target.value)}
                aria-label="Event start time"
                className="neo-input w-full px-3 py-2 text-sm"
              />
            </label>
          )}
          <p className="text-xs text-destructive min-h-4" aria-live="polite">{problem ?? ""}</p>
        </div>

        <div className="space-y-2">
          <p className="text-xs font-semibold" id="event-items">
            Items to open during the event <span className="font-normal text-muted-foreground">· {chosen.length} of {MAX_EVENT_ITEMS}</span>
          </p>
          {loading ? (
            <p role="status" className="text-xs text-muted-foreground">Loading your items…</p>
          ) : forSale.length === 0 ? (
            <p className="text-xs text-muted-foreground">You have nothing for sale right now. You can still host the event and add items later.</p>
          ) : (
            <div role="group" aria-labelledby="event-items" className="max-h-48 space-y-1.5 overflow-y-auto">
              {forSale.map((item) => {
                const picked = chosen.includes(item.id);
                return (
                  <button
                    type="button"
                    key={item.id}
                    aria-pressed={picked}
                    disabled={!picked && chosen.length >= MAX_EVENT_ITEMS}
                    onClick={() => setChosen((ids) => toggleEventItem(ids, item.id))}
                    className={`neo-button flex w-full items-center gap-3 rounded-xl p-2 text-left disabled:opacity-50 ${picked ? "neo-card-inset" : ""}`}
                  >
                    {item.image_url
                      ? <img src={item.image_url} alt="" className="h-10 w-10 shrink-0 rounded-lg object-cover" />
                      : <span className="h-10 w-10 shrink-0 rounded-lg bg-muted" aria-hidden />}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{item.title}</span>
                      <span className="block text-xs text-muted-foreground">
                        {item.type === "auction" ? "Auction" : "Buy now"} · {formatItemPrice(item.price ?? item.current_bid ?? item.starting_bid)}
                      </span>
                    </span>
                    {picked && <Check className="h-4 w-4 shrink-0 text-primary" aria-hidden />}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={save}
          disabled={saving || !!problem}
          className="action-button action-button-primary w-full py-2.5 text-sm disabled:opacity-50"
        >
          {saving ? "Saving…" : when === "later" ? "Plan the event" : "Start the event"}
        </button>
      </DialogContent>
    </Dialog>
  );
};

export default HostEventDialog;
