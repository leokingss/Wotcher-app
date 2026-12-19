/** Rules for invitation-only membership: each member has a fixed number of places to give away. */

/** Places every member starts with; mirrors the default of profiles.invite_allowance. */
export const INVITE_ALLOWANCE = 17;

export type InviteStatus = "pending" | "claimed" | "used" | "expired" | "revoked";
export type InviteView = "pending" | "started" | "joined" | "expired" | "cancelled";

type InviteLike = { status: InviteStatus; expires_at: string };

/** How an invitation stands for the member who sent it. One past its date is expired even before the database says so. */
export const inviteView = (invite: InviteLike, now: number = Date.now()): InviteView => {
  if (invite.status === "used") return "joined";
  if (invite.status === "revoked") return "cancelled";
  if (invite.status === "expired" || new Date(invite.expires_at).getTime() < now) return "expired";
  return invite.status === "claimed" ? "started" : "pending";
};

export const INVITE_VIEW_LABEL: Record<InviteView, string> = {
  pending: "Pending",
  started: "Signing up",
  joined: "Joined",
  expired: "Expired",
  cancelled: "Cancelled",
};

/** A waiting invitation holds one place; it can still be shared or cancelled. */
export const reservesPlace = (invite: InviteLike, now: number = Date.now()) => {
  const view = inviteView(invite, now);
  return view === "pending" || view === "started";
};

/**
 * Places a member can still give away: a friend who joined uses one for good, a waiting
 * invitation reserves one, and a cancelled or expired invitation gives its place back.
 * Mirrors invites_remaining in the database.
 */
export const placesLeft = (allowance: number, invites: InviteLike[], now: number = Date.now()) => {
  const taken = invites.filter((i) => inviteView(i, now) === "joined" || reservesPlace(i, now)).length;
  return Math.max(0, allowance - taken);
};

/** Whole days until a waiting invitation expires, never below zero. */
export const daysLeft = (expiresAt: string, now: number = Date.now()) =>
  Math.max(0, Math.ceil((new Date(expiresAt).getTime() - now) / 86_400_000));

export const inviteLink = (origin: string, code: string) => `${origin}/join?invite=${encodeURIComponent(code)}`;

export const inviteMessage = (link: string) =>
  `I saved you a place on Wotcher. It's invitation only, and this link works once: ${link}`;

/** Opens WhatsApp with the message ready; the member picks who receives it. */
export const whatsappLink = (message: string) => `https://wa.me/?text=${encodeURIComponent(message)}`;

/** Opens the phone's own messaging app with the message ready. */
export const textMessageLink = (message: string) => `sms:?&body=${encodeURIComponent(message)}`;

/** Plain wording for what the backend refused when creating an invitation. */
export const inviteError = (message?: string | null) => {
  const m = (message ?? "").toLowerCase();
  if (m.includes("no invites remaining")) return "You have no invitations left. Cancel one that's still waiting to get its place back.";
  if (m.includes("already exists for that email")) return "You already have an invitation waiting for that email.";
  if (m.includes("email required")) return "Enter your friend's email address.";
  return "The invitation couldn't be created. Try again.";
};

export type GateStatus = "open" | "paused" | "full";

export const parseGateStatus = (value: unknown): GateStatus =>
  value === "paused" || value === "full" ? value : "open";

/** What an invited person is told while new members are not being admitted. */
export const gateMessage = (status: GateStatus) =>
  status === "paused"
    ? "Wotcher isn't admitting new members just now."
    : status === "full"
      ? "Wotcher is full for now."
      : "";

/** True when an account was refused because sign-up is invitation only or closed. */
export const isSignupRefused = (message?: string | null) =>
  /database error saving new user|signup_refused/i.test(message ?? "");

export const SIGNUP_REFUSED_TEXT =
  "No Wotcher account uses that email. Wotcher is invitation only — ask a member for an invitation link.";
