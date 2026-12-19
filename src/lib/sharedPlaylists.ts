/** Rules for shared playlists: the owner lets friends contribute, and a host can link one to Go Live Together. */

/** Friends who can contribute to one playlist; mirrors add_playlist_contributor in the database. */
export const MAX_PLAYLIST_CONTRIBUTORS = 20;

export type PlaylistRole = "owner" | "contributor" | "viewer";

/** What a member is to a playlist: its owner, a friend allowed to add songs, or someone only looking. */
export const playlistRole = (viewerId: string | null | undefined, ownerId: string, contributorIds: string[]): PlaylistRole =>
  !viewerId ? "viewer" : viewerId === ownerId ? "owner" : contributorIds.includes(viewerId) ? "contributor" : "viewer";

/** Owners and contributors add songs. */
export const canAddSongs = (role: PlaylistRole) => role !== "viewer";

/** The owner can take out any song; a contributor only the ones they added. */
export const canRemoveSong = (role: PlaylistRole, viewerId: string | null | undefined, addedBy: string | null | undefined) =>
  role === "owner" || (role === "contributor" && !!viewerId && addedBy === viewerId);

/** Only the owner decides who contributes. */
export const canManageContributors = (role: PlaylistRole) => role === "owner";

export const PLAYLIST_INVITE_TEXT = "added you to a shared playlist";

/** Where a shared-playlist notification opens, or null when it names no playlist. */
export const playlistInvitePath = (metadata?: Record<string, any> | null): string | null =>
  typeof metadata?.playlist_id === "string" && metadata.playlist_id
    ? `/profile?tab=music&filter=playlists&playlist=${metadata.playlist_id}`
    : null;

/** Plain wording for what the backend refused. */
export const sharedPlaylistError = (message?: string): string => {
  const m = message ?? "";
  if (m.includes("only friends")) return "You can only add people you follow or who follow you.";
  if (m.includes("most contributors")) return `A playlist can have up to ${MAX_PLAYLIST_CONTRIBUTORS} contributors.`;
  if (m.includes("only the owner")) return "Only the playlist's owner can do that.";
  if (m.includes("not in the linked playlist")) return "That song is no longer in the playlist.";
  if (m.includes("not shared with you")) return "You can't play that song for everyone.";
  if (m.includes("row-level security")) return "You can't change this playlist.";
  return "Something went wrong. Please try again.";
};
