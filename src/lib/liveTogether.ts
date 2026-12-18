/** Rules for Go Live Together: one host, guests on camera (invited or admitted from the waiting room), and a small audience. */
import type { GuestStatus } from "@/lib/hangout";

export const LIVE_TOGETHER_KIND = "broadcast";
export const LIVE_TOGETHER_NAME = "Go Live Together";
/** Guests on camera besides the host; mirrors live_together_max_guests() in the database. */
export const MAX_LIVE_TOGETHER_GUESTS = 5;
/** Members who can wait for the host at once. */
export const MAX_LIVE_TOGETHER_WAITING = 20;
/** People watching at once; each one is a direct connection from every camera. */
export const MAX_LIVE_TOGETHER_VIEWERS = 8;

type Guest = { user_id: string; status: GuestStatus; updated_at?: string };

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

/** The waiting room: members who asked to come on camera, longest wait first. */
export const waitingRoom = (guests: Guest[]) =>
  [...new Set(
    guests
      .filter((g) => g.status === "requested")
      .sort((a, b) => (a.updated_at ?? "").localeCompare(b.updated_at ?? ""))
      .map((g) => g.user_id),
  )];

/** How the shared view is divided for a number of tiles: one large picture, then two columns, then three. */
export const gridShape = (tiles: number): { cols: number; rows: number } => {
  const n = Math.max(1, tiles);
  const cols = n === 1 ? 1 : n <= 6 ? 2 : 3;
  return { cols, rows: Math.ceil(n / cols) };
};

/**
 * Every camera sends its picture straight to every other camera and to each person watching,
 * so the pictures are made lighter as more cameras join. Undefined means no cap.
 */
export const cameraBitrates = (cameras: number): { camera: number | undefined; viewer: number } =>
  cameras <= 4 ? { camera: undefined, viewer: 350_000 }
    : cameras <= 6 ? { camera: 400_000, viewer: 250_000 }
    : { camera: 250_000, viewer: 180_000 };

export type ChatBadge = "Host" | "On camera" | null;

/** The label shown beside a chat author, so the audience can tell who is on camera. */
export const chatBadge = (authorId: string, hostId: string, cameras: string[]): ChatBadge =>
  authorId === hostId ? "Host" : cameras.includes(authorId) ? "On camera" : null;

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
  if (m.includes("waiting room is full")) return "The waiting room is full right now.";
  if (m.includes("all seats are taken")) return "Every camera seat is taken or waiting for an answer.";
  if (m.includes("room is full")) return "Every camera seat is taken now.";
  if (m.includes("request not found")) return "This member is no longer waiting.";
  if (m.includes("cannot join")) return "You can't join this broadcast.";
  if (m.includes("row-level security")) return "You can't post in this chat.";
  if (m.includes("only friends")) return "You can only invite people you follow or who follow you.";
  if (m.includes("invitation not found")) return "This invitation is no longer open.";
  if (m.includes("audience is full")) return "The audience is full right now.";
  if (m.includes("removed you")) return "The host removed you from this broadcast.";
  if (m.includes("cannot watch")) return "You can't watch this broadcast.";
  if (m.includes("not live")) return "This broadcast has ended.";
  return "Something went wrong. Please try again.";
};
