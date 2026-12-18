import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AddToPlaylistDialog from "./AddToPlaylistDialog";

const toggle = vi.fn();
const toggleTop10 = vi.fn();
const saveState = { saved: false, rank: null as number | null, available: true, loading: false };
const createPlaylist = vi.fn();
const addToPlaylist = vi.fn();
const removeFromPlaylist = vi.fn();
const customState = {
  playlists: [] as { id: string; name: string; trackIds: string[] }[],
  isLoading: false,
  isError: false,
  creating: false,
  changing: false,
};

vi.mock("@/hooks/useTrackSave", () => ({
  useTrackSave: () => ({ ...saveState, toggle, toggleTop10 }),
}));

vi.mock("@/hooks/useMusicPlaylists", () => ({
  useMusicPlaylists: () => ({ ...customState, createPlaylist, addToPlaylist, removeFromPlaylist }),
}));

vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));

describe("AddToPlaylistDialog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    saveState.saved = false;
    saveState.rank = null;
    saveState.available = true;
    saveState.loading = false;
    customState.playlists = [];
    customState.isLoading = false;
    customState.isError = false;
    customState.creating = false;
    customState.changing = false;
    toggle.mockResolvedValue({ removed: false });
    toggleTop10.mockResolvedValue({ removed: false, rank: 2 });
    createPlaylist.mockResolvedValue({ id: "playlist-1", name: "Gym" });
    addToPlaylist.mockResolvedValue(undefined);
    removeFromPlaylist.mockResolvedValue(undefined);
  });

  it("lets a member add one song to Saved songs or My Top 10", async () => {
    render(<AddToPlaylistDialog trackId="track-1" title="Pink Skies" artist="Maya" cover="/cover.jpg" />);

    fireEvent.click(screen.getByRole("button", { name: "Add song to your playlists" }));
    fireEvent.click(await screen.findByRole("button", { name: "Add to Saved songs" }));
    await waitFor(() => expect(toggle).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole("button", { name: "Add to My Top 10" }));
    await waitFor(() => expect(toggleTop10).toHaveBeenCalledTimes(1));
  });

  it("creates a named playlist and adds the current song to it", async () => {
    render(<AddToPlaylistDialog trackId="22222222-2222-2222-2222-222222222202" title="Paper Sun" artist="Lina" cover="/cover.jpg" />);

    fireEvent.click(screen.getByRole("button", { name: "Add song to your playlists" }));
    fireEvent.change(await screen.findByLabelText("New playlist name"), { target: { value: "Gym" } });
    fireEvent.click(screen.getByRole("button", { name: "Create playlist" }));

    await waitFor(() => expect(createPlaylist).toHaveBeenCalledWith("Gym"));
    expect(addToPlaylist).toHaveBeenCalledWith({ playlistId: "playlist-1", trackId: "22222222-2222-2222-2222-222222222202" });
  });

  it("does not attempt to save when the viewer is signed out", async () => {
    saveState.available = false;
    render(<AddToPlaylistDialog trackId="track-1" title="Pink Skies" artist="Maya" cover="/cover.jpg" />);

    fireEvent.click(screen.getByRole("button", { name: "Add song to your playlists" }));
    fireEvent.click(await screen.findByRole("button", { name: "Add to Saved songs" }));

    expect(toggle).not.toHaveBeenCalled();
    expect(toggleTop10).not.toHaveBeenCalled();
  });
});
