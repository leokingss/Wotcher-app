// Private and public profiles, Instagram-style: a private profile shows only its
// name, picture and follower / following counts to people who are not approved followers.

/** The viewer's follow of the profile: none, a request waiting for approval, or approved. */
export type FollowState = "none" | "pending" | "accepted";

interface ViewerOfProfile {
  isPrivate: boolean;
  isOwner: boolean;
  followState: FollowState;
}

/** Whether the viewer may see the profile's posts, music, shop, highlights and follower lists. */
export const canViewProfileContent = ({ isPrivate, isOwner, followState }: ViewerOfProfile): boolean =>
  !isPrivate || isOwner || followState === "accepted";

/** Text on the follow button once the viewer has followed or asked to follow. */
export const followButtonLabel = (followState: FollowState): string =>
  followState === "pending" ? "Requested" : followState === "accepted" ? "Following" : "Follow";
