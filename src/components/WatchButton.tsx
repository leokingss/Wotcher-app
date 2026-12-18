import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Eye, Heart } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { useListingFavorites } from "@/hooks/useListingFavorites";
import { useAuctionReminders } from "@/hooks/useAuctionReminders";
import { availableLeads, suggestedLead, type ReminderKind } from "@/lib/auctionReminders";

interface Props {
  listingId: string;
  type: "fixed" | "auction";
  title: string;
  startsAt: string | null;
  endsAt: string | null;
  className?: string;
}

/**
 * One tap adds a buy-now item to favourites or watches an auction. Watching
 * an auction then asks whether to be notified before it starts and before it closes.
 */
const WatchButton = ({ listingId, type, title, startsAt, endsAt, className = "" }: Props) => {
  const navigate = useNavigate();
  const { signedIn, has, add, remove } = useListingFavorites();
  const reminders = useAuctionReminders();
  const [asking, setAsking] = useState(false);
  const [want, setWant] = useState<Record<ReminderKind, boolean>>({ start: true, end: true });
  const [lead, setLead] = useState<Record<ReminderKind, number | null>>({ start: null, end: null });
  const [saving, setSaving] = useState(false);

  const auction = type === "auction";
  const on = has(listingId);
  const Icon = auction ? Eye : Heart;
  const label = auction ? (on ? "Stop watching" : "Watch auction") : on ? "Remove from favourites" : "Add to favourites";

  const toggle = async () => {
    if (!signedIn) {
      toast.error(auction ? "Sign in to watch auctions" : "Sign in to save favourites");
      navigate("/auth");
      return;
    }
    try {
      if (on) {
        await remove.mutateAsync(listingId);
        if (auction) await reminders.remove.mutateAsync({ listingId, kind: "all" });
        toast.success(auction ? "No longer watching" : "Removed from favourites");
        return;
      }
      await add.mutateAsync(listingId);
      if (!auction) { toast.success("Added to favourites"); return; }
      const next = { start: suggestedLead("start", startsAt), end: suggestedLead("end", endsAt) };
      if (next.start == null && next.end == null) { toast.success("Watching this auction"); return; }
      setLead(next);
      setWant({ start: next.start != null, end: next.end != null });
      setAsking(true);
    } catch {
      toast.error("Couldn't save that. Please try again.");
    }
  };

  const saveReminders = async () => {
    setSaving(true);
    try {
      const kinds = (["start", "end"] as ReminderKind[]).filter((k) => want[k] && lead[k] != null);
      for (const kind of kinds) await reminders.save.mutateAsync({ listingId, minutes: lead[kind]!, kind });
      toast.success(kinds.length ? "Watching — we'll notify you" : "Watching this auction");
      setAsking(false);
    } catch {
      toast.error("Couldn't save the reminder. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const row = (kind: ReminderKind, text: string, at: string | null) => {
    const leads = availableLeads(at);
    if (leads.length === 0 || lead[kind] == null) return null;
    const id = `watch-${kind}-${listingId}`;
    return (
      <div className="flex items-center gap-3">
        <Switch id={id} checked={want[kind]} onCheckedChange={(v) => setWant((w) => ({ ...w, [kind]: v }))} />
        <label htmlFor={id} className="flex-1 text-sm">{text}</label>
        <select
          aria-label={`How long ${text.toLowerCase()}`}
          value={lead[kind]!}
          disabled={!want[kind]}
          onChange={(e) => setLead((l) => ({ ...l, [kind]: Number(e.target.value) }))}
          className="neo-card-inset rounded-lg px-2 py-1.5 bg-transparent text-xs outline-none disabled:opacity-40"
        >
          {leads.map((p) => <option key={p.minutes} value={p.minutes} className="bg-background text-foreground">{p.label}</option>)}
        </select>
      </div>
    );
  };

  return (
    <>
      <button
        type="button"
        aria-label={label}
        aria-pressed={on}
        title={label}
        onClick={(e) => { e.stopPropagation(); toggle(); }}
        className={`neo-button-icon flex items-center justify-center transition-transform active:scale-90 ${className}`}
      >
        <Icon className={`w-4 h-4 ${on ? "text-primary" : "text-white"} ${on && !auction ? "fill-primary" : ""}`} />
      </button>
      <Dialog open={asking} onOpenChange={setAsking}>
        <DialogContent className="max-w-sm rounded-2xl border-0 neo-card" onClick={(e) => e.stopPropagation()}>
          <DialogHeader>
            <DialogTitle>You're watching this auction</DialogTitle>
            <DialogDescription>
              Would you like a notification about “{title}”?
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            {row("start", "Before the auction starts", startsAt)}
            {row("end", "Before it goes under the hammer", endsAt)}
          </div>
          <div className="flex gap-2 justify-end pt-2">
            <button type="button" onClick={() => setAsking(false)} className="neo-button px-4 py-2 rounded-lg text-xs font-semibold text-muted-foreground">
              No thanks
            </button>
            <button type="button" onClick={saveReminders} disabled={saving || (!want.start && !want.end)} className="action-button action-button-primary px-4 disabled:opacity-50">
              {saving ? "Saving…" : "Notify me"}
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default WatchButton;
