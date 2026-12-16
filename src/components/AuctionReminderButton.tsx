import { useState } from "react";
import { Bell, BellRing, Check } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { toast } from "@/hooks/use-toast";
import { useAuctionReminders } from "@/hooks/useAuctionReminders";
import { REMINDER_PRESETS, canSetReminder, formatLead } from "@/lib/auctionReminders";

const PRESETS = REMINDER_PRESETS;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface Props {
  listingId: string;
  title: string;
  endsAt: string | null;
  className?: string;
}

const AuctionReminderButton = ({ listingId, endsAt, className }: Props) => {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const { signedIn, byListing, save, remove } = useAuctionReminders();
  const reminder = byListing.get(listingId);

  const setReminder = async (minutes: number) => {
    setOpen(false);
    if (!signedIn) {
      toast({ title: "Sign in to set a reminder" });
      navigate("/auth");
      return;
    }
    if (!UUID_RE.test(listingId)) {
      toast({ title: "Sample auction", description: "Reminders can be set on real auctions." });
      return;
    }
    if (!canSetReminder(endsAt, minutes)) {
      toast({ title: "Too late", description: `Auction ends in less than ${formatLead(minutes)}.` });
      return;
    }
    try {
      await save.mutateAsync({ listingId, minutes });
      toast({
        title: "Reminder set",
        description: `We'll notify you ${formatLead(minutes)} before it ends.`,
      });
    } catch {
      toast({ title: "Couldn't save the reminder", description: "Please try again." });
    }
  };

  const clearReminder = async () => {
    setOpen(false);
    try {
      await remove.mutateAsync(listingId);
      toast({ title: "Reminder removed" });
    } catch {
      toast({ title: "Couldn't remove the reminder", description: "Please try again." });
    }
  };

  const active = !!reminder && new Date(reminder.remind_at).getTime() > Date.now();

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          onClick={(e) => e.stopPropagation()}
          className={`neo-button-icon flex items-center justify-center ${
            active ? "!text-primary" : "text-white"
          } ${className ?? ""}`}
          aria-label={active ? "Reminder set" : "Set bid reminder"}
        >
          {active ? <BellRing className="w-4 h-4" /> : <Bell className="w-4 h-4" />}
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        side="top"
        className="w-56 p-2 neo-card rounded-2xl border-0"
        onClick={(e) => e.stopPropagation()}
      >
        <p className="text-[11px] uppercase tracking-wider text-muted-foreground px-2 py-1.5">
          Remind me before it ends
        </p>
        <div className="grid grid-cols-2 gap-1.5">
          {PRESETS.map((p) => {
            const tooLate = !canSetReminder(endsAt, p.minutes);
            const chosen = active && reminder?.minutes_before === p.minutes;
            return (
              <button
                key={p.minutes}
                disabled={tooLate}
                onClick={() => setReminder(p.minutes)}
                className={`text-xs font-medium py-2 rounded-xl neo-button-icon disabled:opacity-30 disabled:cursor-not-allowed hover:!text-primary transition-colors ${chosen ? "!text-primary" : ""}`}
              >
                {p.label}
              </button>
            );
          })}
        </div>
        {active && (
          <button
            onClick={clearReminder}
            className="mt-2 w-full text-[11px] text-muted-foreground hover:text-foreground py-1.5 flex items-center justify-center gap-1"
          >
            <Check className="w-3 h-3" /> Clear reminder
          </button>
        )}
      </PopoverContent>
    </Popover>
  );
};

export default AuctionReminderButton;
