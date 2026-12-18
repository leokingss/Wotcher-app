import { useEffect, useState } from "react";
import { Compass, Gavel, Music, SlidersHorizontal, Users } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { useAppTour } from "@/hooks/useAppTour";
import { APP_TOUR_STEPS } from "@/lib/appTour";
import WotcherMark from "@/components/WotcherMark";
import { consumeClaimedInvite, consumeInvite } from "@/hooks/useInvites";

const INVITE_STORAGE_KEY = "pending_invite_code";

const HIGHLIGHTS = [
  { Icon: SlidersHorizontal, text: "Choose Latest, Popular or For You — you set the feed rules" },
  { Icon: Music, text: "Play, save and comment on music and videos" },
  { Icon: Gavel, text: "Buy, sell and bid in the marketplace and live auctions" },
  { Icon: Users, text: "Hang out live with up to 4 guests" },
];

/** Shown once to a new member, before their first feed. */
const Welcome = () => {
  const { user, profile, markWelcomed } = useAuth();
  const { startTour } = useAppTour();
  const [busy, setBusy] = useState(false);

  // The confirmation email lands here, not on the sign-in page, so the invite
  // the member joined with is marked as used here (also on another device).
  useEffect(() => {
    if (!user) return;
    const code = localStorage.getItem(INVITE_STORAGE_KEY) ?? (user.user_metadata?.invite_code as string | undefined);
    const redemption = code ? consumeInvite(code) : consumeClaimedInvite();
    redemption.catch(() => {}).finally(() => localStorage.removeItem(INVITE_STORAGE_KEY));
  }, [user]);

  const go = async (tour: boolean) => {
    setBusy(true);
    await markWelcomed();
    if (tour) startTour();
  };

  return (
    <div className="fixed inset-0 z-[60] overflow-y-auto bg-background flex items-center justify-center px-6 py-10">
      <div className="w-full max-w-sm space-y-7 text-center">
        <WotcherMark className="w-32" />
        <div className="space-y-2">
          <h1 className="text-2xl font-bold tracking-tight">
            Welcome{profile?.username ? `, @${profile.username}` : ""}
          </h1>
          <p className="text-sm text-muted-foreground">Others decide what you see. Here, you decide.</p>
        </div>
        <ul className="neo-card-inset rounded-3xl p-5 space-y-3.5 text-left">
          {HIGHLIGHTS.map(({ Icon, text }) => (
            <li key={text} className="flex items-start gap-3 text-sm">
              <Icon className="w-4 h-4 mt-0.5 shrink-0 text-primary" />
              <span>{text}</span>
            </li>
          ))}
        </ul>
        <div className="space-y-3">
          <button
            onClick={() => go(true)}
            disabled={busy}
            className="action-button action-button-primary w-full flex items-center justify-center gap-2 disabled:opacity-40"
          >
            <Compass className="w-4 h-4" /> Start the tour
          </button>
          <p className="text-xs text-muted-foreground">
            {APP_TOUR_STEPS.length} quick stops through the real app. Nothing is posted, bought or bid for you.
          </p>
          <button
            onClick={() => go(false)}
            disabled={busy}
            className="block w-full text-center text-sm text-muted-foreground hover:text-foreground"
          >
            Skip to my feed
          </button>
        </div>
      </div>
    </div>
  );
};

export default Welcome;
