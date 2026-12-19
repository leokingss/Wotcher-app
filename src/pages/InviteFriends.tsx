import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, CheckCircle2, Clock, Copy, Link2, Mail, MessageCircle, MessageSquareText, Share2, Trash2, XCircle } from "lucide-react";
import { toast } from "sonner";
import { useInvites, inviteUrl, type Invite } from "@/hooks/useInvites";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Switch } from "@/components/ui/switch";
import {
  INVITE_VIEW_LABEL, daysLeft, inviteError, inviteMessage, inviteView, reservesPlace,
  textMessageLink, whatsappLink, type InviteView,
} from "@/lib/invitations";
import { formatRelative } from "@/lib/time";

const VIEW_META: Record<InviteView, { tone: string; Icon: typeof Clock }> = {
  pending: { tone: "text-muted-foreground", Icon: Clock },
  started: { tone: "text-primary", Icon: Clock },
  joined: { tone: "text-primary", Icon: CheckCircle2 },
  expired: { tone: "text-muted-foreground", Icon: XCircle },
  cancelled: { tone: "text-muted-foreground", Icon: XCircle },
};

const shareRow = "neo-button-inset w-full flex items-center justify-between px-4 py-3 rounded-xl text-sm hover:text-primary transition-all";

const InviteFriends = () => {
  const navigate = useNavigate();
  const { invites, allowance, usedCount, pendingCount, remaining, loading, createInvite, revokeInvite } = useInvites();
  const [lockToEmail, setLockToEmail] = useState(false);
  const [email, setEmail] = useState("");
  const [creating, setCreating] = useState(false);
  const [sharing, setSharing] = useState<Invite | null>(null);
  const [cancelling, setCancelling] = useState<Invite | null>(null);

  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const canCreate = remaining > 0 && !creating && (!lockToEmail || emailOk);

  const create = async () => {
    setCreating(true);
    try {
      const invite = await createInvite(
        lockToEmail ? { invite_type: "email", invitee_email: email.trim() } : { invite_type: "share_link" },
      );
      setEmail("");
      setLockToEmail(false);
      setSharing(invite);
    } catch (e: any) {
      toast.error(inviteError(e?.message));
    } finally {
      setCreating(false);
    }
  };

  const copy = async (invite: Invite) => {
    try {
      await navigator.clipboard.writeText(inviteUrl(invite.code));
      toast.success("Invitation link copied");
    } catch {
      toast.error("Couldn't copy. Press and hold the link to copy it.");
    }
  };

  const shareMore = async (invite: Invite) => {
    const url = inviteUrl(invite.code);
    try { await navigator.share({ title: "Your Wotcher invitation", text: inviteMessage(url) }); } catch { /* closed by the member */ }
  };

  const cancel = async () => {
    if (!cancelling) return;
    try {
      await revokeInvite(cancelling.id);
      toast.success("Invitation cancelled. Its place is yours again.");
    } catch {
      toast.error("The invitation couldn't be cancelled. Try again.");
    } finally {
      setCancelling(null);
    }
  };

  const message = sharing ? inviteMessage(inviteUrl(sharing.code)) : "";

  return (
    <div className="min-h-screen pb-32 px-5 pt-6 max-w-xl mx-auto">
      <button onClick={() => navigate(-1)} aria-label="Back" className="neo-button-icon p-2 mb-4">
        <ArrowLeft className="w-5 h-5" />
      </button>

      <div className="space-y-1 mb-6">
        <h1 className="text-2xl font-bold tracking-tight">Invite friends</h1>
        <p className="text-sm text-muted-foreground">
          Wotcher is invitation only. You have {allowance} invitations, and each link lets one friend join.
        </p>
      </div>

      <div className="grid grid-cols-3 gap-3 mb-6">
        <Stat label="Left" value={remaining} accent />
        <Stat label="Joined" value={usedCount} />
        <Stat label="Waiting" value={pendingCount} />
      </div>

      <section className="neo-card rounded-3xl p-5 space-y-4 mb-6">
        <div className="space-y-1">
          <h2 className="text-sm font-semibold flex items-center gap-2"><Link2 className="w-4 h-4" /> New invitation</h2>
          <p className="text-xs text-muted-foreground">
            Create a link, then send it by WhatsApp or text. It holds one of your places for 30 days, and you get the place back if you cancel it or it expires.
          </p>
        </div>

        <label className="flex items-center justify-between gap-3 text-sm">
          <span>Only for one email address</span>
          <Switch checked={lockToEmail} onCheckedChange={setLockToEmail} aria-label="Only for one email address" />
        </label>
        {lockToEmail && (
          <div className="space-y-1.5">
            <input
              type="email" placeholder="friend@example.com" aria-label="Friend's email address" autoComplete="off" value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="neo-card-inset w-full px-4 py-3 rounded-xl bg-transparent outline-none text-sm"
            />
            <p className="text-xs text-muted-foreground">Only someone joining with this email can use the link.</p>
          </div>
        )}

        <button
          disabled={!canCreate}
          onClick={create}
          className="action-button action-button-primary w-full disabled:opacity-50"
        >
          {creating ? "Creating…" : "Create invitation link"}
        </button>
        <div aria-live="polite">
          {!loading && remaining <= 0 && (
            <p className="text-xs text-muted-foreground">
              You have no invitations left{pendingCount > 0 ? ". Cancel one that's still waiting to get its place back." : "."}
            </p>
          )}
        </div>
      </section>

      <h2 className="text-sm font-semibold mb-3 px-1">Your invitations</h2>
      {loading ? (
        <p className="text-sm text-muted-foreground px-1">Loading…</p>
      ) : invites.length === 0 ? (
        <p className="text-sm text-muted-foreground px-1">You haven't invited anyone yet.</p>
      ) : (
        <ul className="space-y-2">
          {invites.map((i) => {
            const view = inviteView(i);
            const { tone, Icon } = VIEW_META[view];
            const waiting = reservesPlace(i);
            const days = daysLeft(i.expires_at);
            return (
              <li key={i.id} className="neo-card rounded-2xl p-4 flex items-center gap-3" data-testid="invite-row">
                <div className={`shrink-0 ${tone}`}><Icon className="w-5 h-5" /></div>
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium truncate">{i.invitee_email ?? "Invitation link"}</div>
                  <div className="text-xs text-muted-foreground">
                    {INVITE_VIEW_LABEL[view]} · sent {formatRelative(i.created_at)}
                    {waiting && <> · {days === 0 ? "expires today" : `${days} ${days === 1 ? "day" : "days"} left`}</>}
                  </div>
                </div>
                {waiting && (
                  <>
                    <button onClick={() => setSharing(i)} className="neo-button-icon p-2" aria-label="Send this invitation">
                      <Share2 className="w-4 h-4" />
                    </button>
                    <button onClick={() => setCancelling(i)} className="neo-button-icon p-2 text-destructive" aria-label="Cancel this invitation">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <Dialog open={!!sharing} onOpenChange={(open) => { if (!open) setSharing(null); }}>
        <DialogContent className="max-w-sm rounded-3xl">
          <DialogHeader>
            <DialogTitle>Send your invitation</DialogTitle>
            <DialogDescription>
              {sharing?.invitee_email
                ? `This link only works for ${sharing.invitee_email}.`
                : "This link works once, for the first friend who joins with it."}
            </DialogDescription>
          </DialogHeader>
          {sharing && (
            <div className="space-y-2">
              <a href={whatsappLink(message)} target="_blank" rel="noopener noreferrer" className={shareRow}>
                <span>WhatsApp</span><MessageCircle className="w-5 h-5 text-primary" />
              </a>
              <a href={textMessageLink(message)} className={shareRow}>
                <span>Text message</span><MessageSquareText className="w-5 h-5 text-primary" />
              </a>
              {sharing.invitee_email && (
                <a href={`mailto:${sharing.invitee_email}?subject=${encodeURIComponent("Your Wotcher invitation")}&body=${encodeURIComponent(message)}`} className={shareRow}>
                  <span>Email</span><Mail className="w-5 h-5 text-primary" />
                </a>
              )}
              <button onClick={() => copy(sharing)} className={shareRow}>
                <span>Copy link</span><Copy className="w-5 h-5 text-primary" />
              </button>
              {typeof navigator.share === "function" && (
                <button onClick={() => shareMore(sharing)} className={shareRow}>
                  <span>More options</span><Share2 className="w-5 h-5 text-primary" />
                </button>
              )}
              <p className="text-xs text-muted-foreground break-all pt-1" data-testid="invite-link">{inviteUrl(sharing.code)}</p>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!cancelling} onOpenChange={(open) => { if (!open) setCancelling(null); }}>
        <AlertDialogContent className="max-w-sm rounded-3xl">
          <AlertDialogHeader>
            <AlertDialogTitle>Cancel this invitation?</AlertDialogTitle>
            <AlertDialogDescription>The link will stop working and you get its place back.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction onClick={cancel}>Cancel invitation</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

const Stat = ({ label, value, accent }: { label: string; value: number; accent?: boolean }) => (
  <div className="neo-card rounded-2xl p-4 text-center">
    <div className={`text-2xl font-bold tabular-nums ${accent ? "text-primary" : ""}`} data-testid={`invite-stat-${label.toLowerCase()}`}>{value}</div>
    <div className="text-[11px] uppercase tracking-wider text-muted-foreground mt-1">{label}</div>
  </div>
);

export default InviteFriends;
