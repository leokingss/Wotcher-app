/** Rules for real Hang Out rooms, shared by the room screen and its tests. */
export const MAX_HANGOUT_GUESTS = 4;

export type GuestStatus = "requested" | "approved" | "declined" | "removed" | "left" | "invited";
export type MyHangoutRole = "host" | "guest" | "waiting" | "invited" | "declined" | "removed" | "visitor";

/** What the signed-in member is in this room. */
export const myHangoutRole = (
  myId: string | null | undefined,
  hostId: string,
  guests: { user_id: string; status: GuestStatus }[],
): MyHangoutRole => {
  if (!myId) return "visitor";
  if (myId === hostId) return "host";
  const mine = guests.find((g) => g.user_id === myId)?.status;
  if (mine === "approved") return "guest";
  if (mine === "requested") return "waiting";
  if (mine === "invited") return "invited";
  if (mine === "declined") return "declined";
  if (mine === "removed") return "removed";
  return "visitor";
};

/** Only the host and approved guests are connected by camera and microphone. */
export const isInCall = (role: MyHangoutRole) => role === "host" || role === "guest";

/** The host plus each approved guest; requests and old seats do not count. */
export const hangoutOccupancy = (
  hostId: string,
  guests: { user_id: string; status: GuestStatus }[],
) => 1 + new Set(
  guests.filter((g) => g.status === "approved" && g.user_id !== hostId).map((g) => g.user_id),
).size;

/** Membership activity also tells other viewers to refresh seats after a leave. */
export const isHangoutMembershipActivity = (kind: string) => kind === "join" || kind === "leave";

/**
 * When two members offer to connect at the same moment, the one whose id sorts
 * first keeps their offer and the other accepts it.
 */
export const keepsOwnOffer = (myId: string, otherId: string) => myId < otherId;
