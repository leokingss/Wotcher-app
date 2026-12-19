import { canAddSongs, canManageContributors, canRemoveSong, playlistInvitePath, playlistRole, sharedPlaylistError } from "./sharedPlaylists";

describe("shared playlists", () => {
  it("knows the owner, a contributor and everyone else apart", () => {
    expect(playlistRole("owner", "owner", ["friend"])).toBe("owner");
    expect(playlistRole("friend", "owner", ["friend"])).toBe("contributor");
    expect(playlistRole("stranger", "owner", ["friend"])).toBe("viewer");
    expect(playlistRole(null, "owner", ["friend"])).toBe("viewer");
  });

  it("lets only the owner and the friends they allowed add songs", () => {
    expect(canAddSongs("owner")).toBe(true);
    expect(canAddSongs("contributor")).toBe(true);
    expect(canAddSongs("viewer")).toBe(false);
  });

  it("lets the owner remove any song and a contributor only their own", () => {
    expect(canRemoveSong("owner", "owner", "friend")).toBe(true);
    expect(canRemoveSong("contributor", "friend", "friend")).toBe(true);
    expect(canRemoveSong("contributor", "friend", "owner")).toBe(false);
    expect(canRemoveSong("viewer", "stranger", "stranger")).toBe(false);
  });

  it("keeps the choice of contributors with the owner", () => {
    expect(canManageContributors("owner")).toBe(true);
    expect(canManageContributors("contributor")).toBe(false);
  });

  it("opens the playlist from its notification", () => {
    expect(playlistInvitePath({ playlist_id: "abc" })).toBe("/profile?tab=music&filter=playlists&playlist=abc");
    expect(playlistInvitePath({})).toBeNull();
  });

  it("explains a refused friend in plain words", () => {
    expect(sharedPlaylistError("only friends can be added")).toBe("You can only add people you follow or who follow you.");
  });
});
