/** Rules for Go Live Together: one host, up to three invited friends on camera, and a small audience. */
import type { GuestStatus } from "@/lib/hangout";

export const LIVE_TOGETHER_KIND = "broadcast";
export const LIVE_TOGETHER_NAME = "Go Live Together";
/** Friends on camera besides the host, so four cameras at most. */
export const MAX_LIVE_TOGETHER_GUESTS = 3;
/** People watching at once; each one is a direct connection from every camera. */
export const MAX_LIVE_TOGETHER_VIEWERS = 8;

type Guest = { user_id: string; status: GuestStatus };

const idsWith = (guests: Guest[], statuses: GuestStatus[]) =>
  [...new Set(guests.filter((g) => statuses.includes(g.status)).map((g) => g.user_id))];

/** The cameras in the shared view: the host first, then friends in the order they joined. */
export const cameraOrder = (hostId: string, guests: Guest[]) =>
  [hostId, ...idsWith(guests, ["approved"]).filter((id) => id !== hostId)].slice(0, MAX_LIVE_TOGETHER_GUESTS + 1);

/** Friends whose invitation is still waiting for an answer. */
export const pendingInvites = (guests: Guest[]) => idsWith(guests, ["invited"]);

/** An unanswered invitation holds a seat, so the host can never over-invite. */
export const openSeats = (guests: Guest[]) =>
  Math.max(0, MAX_LIVE_TOGETHER_GUESTS - idsWith(guests, ["approved", "invited"]).length);

export type InviteState = "on_camera" | "invited" | "can_invite" | "full";

/** What the host can do with one friend in the invite list. */
export const inviteState = (friendId: string, guests: Guest[]): InviteState => {
  const status = guests.find((g) => g.user_id === friendId)?.status;
  if (status === "approved") return "on_camera";
  if (status === "invited") return "invited";
  return openSeats(guests) > 0 ? "can_invite" : "full";
};

/** The room's saved count covers everyone; the audience is whoever is not on camera. */
export const watchingCount = (viewerCount: number | null | undefined, onCamera: number) =>
  Math.max(0, (viewerCount ?? 0) - onCamera);

export const LIVE_INVITE_TEXT = "invited you to go live together";

/** Where an invitation notification opens, or null when it names no room. */
export const liveInvitePath = (metadata?: Record<string, any> | null): string | null =>
  typeof metadata?.room_id === "string" && metadata.room_id ? `/live/${metadata.room_id}` : null;

/** Plain wording for what the backend refused. */
export const liveTogetherError = (message?: string): string => {
  const m = message ?? "";
  if (m.includes("all seats are taken")) return "All three seats are taken or waiting for an answer.";
  if (m.includes("room is full")) return "All three seats are taken now.";
  if (m.includes("only friends")) return "You can only invite people you follow or who follow you.";
  if (m.includes("invitation not found")) return "This invitation is no longer open.";
  if (m.includes("audience is full")) return "The audience is full right now.";
  if (m.includes("removed you")) return "The host removed you from this broadcast.";
  if (m.includes("cannot watch")) return "You can't watch this broadcast.";
  if (m.includes("not live")) return "This broadcast has ended.";
  return "Something went wrong. Please try again.";
};
