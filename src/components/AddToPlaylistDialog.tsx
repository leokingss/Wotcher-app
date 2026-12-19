import { FormEvent, useState } from "react";
import { Bookmark, Check, ListMusic, ListPlus, Plus, Trophy } from "lucide-react";
import { toast } from "sonner";
import { useTrackSave } from "@/hooks/useTrackSave";
import { useMusicPlaylists } from "@/hooks/useMusicPlaylists";
import { isLibraryTrackId } from "@/lib/playerQueue";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

interface AddToPlaylistDialogProps {
  trackId: string | number;
  title: string;
  artist: string;
  cover: string;
}

/** Add an uploaded song to Saved, the viewer's Top 10, and named playlists. */
const AddToPlaylistDialog = ({ trackId, title, artist, cover }: AddToPlaylistDialogProps) => {
  const [open, setOpen] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState("");
  const save = useTrackSave(trackId);
  const custom = useMusicPlaylists();
  const inTop10 = save.rank !== null;
  const uploadedTrackId = isLibraryTrackId(trackId) ? trackId : null;

  const toggleSaved = async () => {
    if (!save.available) {
      toast.error("Sign in to add songs to your playlists");
      return;
    }
    try {
      const result = await save.toggle();
      if (result.removed) toast("Removed from Saved songs and My Top 10");
      else toast.success("Added to Saved songs");
    } catch (error: any) {
      toast.error(error?.message ?? "Couldn’t update Saved songs");
    }
  };

  const toggleTop10 = async () => {
    if (!save.available) {
      toast.error("Sign in to add songs to your playlists");
      return;
    }
    const wasRanked = inTop10;
    try {
      const result = await save.toggleTop10();
      if (wasRanked) toast("Removed from My Top 10; kept in Saved songs");
      else toast.success(`Added to My Top 10 at #${result.rank} and Saved songs`);
    } catch (error: any) {
      toast.error(error?.message ?? "Couldn’t update My Top 10");
    }
  };

  const toggleCustomPlaylist = async (playlistId: string, name: string, includesTrack: boolean) => {
    if (!save.available || !uploadedTrackId) {
      toast.error("Sign in to add songs to your playlists");
      return;
    }
    try {
      if (includesTrack) {
        await custom.removeFromPlaylist({ playlistId, trackId: uploadedTrackId });
        toast(`Removed from “${name}”`);
      } else {
        await custom.addToPlaylist({ playlistId, trackId: uploadedTrackId });
        toast.success(`Added to “${name}”`);
      }
    } catch (error: any) {
      toast.error(error?.message ?? `Couldn’t update “${name}”`);
    }
  };

  const createNamedPlaylist = async (event: FormEvent) => {
    event.preventDefault();
    if (!save.available || !uploadedTrackId) {
      toast.error("Sign in to create a playlist");
      return;
    }
    let playlist: { id: string; name: string };
    try {
      playlist = await custom.createPlaylist(newPlaylistName);
    } catch (error: any) {
      toast.error(error?.message ?? "Couldn’t create the playlist");
      return;
    }
    try {
      await custom.addToPlaylist({ playlistId: playlist.id, trackId: uploadedTrackId });
      setNewPlaylistName("");
      toast.success(`Created “${playlist.name}” and added the song`);
    } catch (error: any) {
      toast.error(`“${playlist.name}” was created, but the song couldn’t be added. Try it from the playlist list.`);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button
          type="button"
          aria-label="Add song to your playlists"
          title="Add to your playlists"
          className={`neo-button-icon p-2.5 ${save.saved ? "text-primary" : ""}`}
        >
          <ListPlus className="w-5 h-5" />
        </button>
      </DialogTrigger>
      <DialogContent className="neo-card max-h-[90vh] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-3xl border-border/50 p-5">
        <DialogHeader className="pr-8 text-left">
          <DialogTitle>Add to your music</DialogTitle>
          <DialogDescription>Choose one or more collections for this song.</DialogDescription>
        </DialogHeader>

        <div className="flex items-center gap-3 rounded-2xl bg-muted/30 p-3">
          <img src={cover} alt="" className="h-12 w-12 shrink-0 rounded-xl object-cover" />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{title}</p>
            <p className="truncate text-xs text-muted-foreground">{artist}</p>
          </div>
        </div>

        <div className="space-y-2">
          <button
            type="button"
            onClick={toggleSaved}
            disabled={save.loading}
            aria-label={save.saved ? "Remove from Saved songs" : "Add to Saved songs"}
            className={`neo-button flex w-full items-center gap-3 rounded-2xl p-3 text-left disabled:opacity-60 ${save.saved ? "neo-card-inset" : ""}`}
          >
            <Bookmark className={`h-5 w-5 shrink-0 ${save.saved ? "fill-primary text-primary" : "text-muted-foreground"}`} />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold">Saved songs</span>
              <span className="block text-xs text-muted-foreground">Keep it in your music library</span>
            </span>
            {save.saved && <Check className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />}
          </button>

          <button
            type="button"
            onClick={toggleTop10}
            disabled={save.loading}
            aria-label={inTop10 ? `Remove from My Top 10 (#${save.rank})` : "Add to My Top 10"}
            className={`neo-button flex w-full items-center gap-3 rounded-2xl p-3 text-left disabled:opacity-60 ${inTop10 ? "neo-card-inset" : ""}`}
          >
            <Trophy className={`h-5 w-5 shrink-0 ${inTop10 ? "text-primary" : "text-muted-foreground"}`} />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold">My Top 10</span>
              <span className="block text-xs text-muted-foreground">
                {inTop10 ? `Ranked #${save.rank} · also in Saved songs` : "Give it a rank · also adds to Saved"}
              </span>
            </span>
            {inTop10 && <span className="shrink-0 text-sm font-bold text-primary">#{save.rank}</span>}
          </button>
        </div>

        <div className="space-y-2 border-t border-border/50 pt-4">
          <div>
            <h3 className="text-sm font-semibold">Your named playlists</h3>
            <p className="text-xs text-muted-foreground">Collections on your profile, private unless you share them</p>
          </div>

          {custom.isLoading ? (
            <p role="status" className="py-2 text-xs text-muted-foreground">Loading playlists…</p>
          ) : custom.isError ? (
            <p role="alert" className="py-2 text-xs text-muted-foreground">Couldn’t load named playlists.</p>
          ) : (
            <div className="max-h-44 space-y-2 overflow-y-auto">
              {custom.playlists.map((playlist) => {
                const includesTrack = !!uploadedTrackId && playlist.trackIds.includes(uploadedTrackId);
                return (
                  <button
                    type="button"
                    key={playlist.id}
                    onClick={() => toggleCustomPlaylist(playlist.id, playlist.name, includesTrack)}
                    disabled={custom.changing}
                    aria-label={includesTrack ? `Remove from ${playlist.name}` : `Add to ${playlist.name}`}
                    className={`neo-button flex w-full items-center gap-3 rounded-2xl p-3 text-left disabled:opacity-60 ${includesTrack ? "neo-card-inset" : ""}`}
                  >
                    <ListMusic className={`h-5 w-5 shrink-0 ${includesTrack ? "text-primary" : "text-muted-foreground"}`} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{playlist.name}</span>
                      <span className="block text-xs text-muted-foreground">
                        {playlist.trackIds.length} {playlist.trackIds.length === 1 ? "song" : "songs"}
                        {playlist.ownerName ? ` · shared by @${playlist.ownerName}` : playlist.contributorIds?.length ? " · shared with friends" : ""}
                      </span>
                    </span>
                    {includesTrack && <Check className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
          )}

          {save.available && uploadedTrackId ? (
            <form onSubmit={createNamedPlaylist} className="flex gap-2 pt-1">
              <input
                aria-label="New playlist name"
                value={newPlaylistName}
                onChange={(event) => setNewPlaylistName(event.target.value)}
                placeholder="New playlist name"
                maxLength={60}
                className="neo-input min-w-0 flex-1 px-3 py-2 text-sm"
              />
              <button type="submit" disabled={custom.creating || !newPlaylistName.trim()} className="neo-button flex items-center gap-1 px-3 text-xs font-semibold disabled:opacity-50">
                <Plus className="h-4 w-4" /> Create playlist
              </button>
            </form>
          ) : (
            <p className="text-xs text-muted-foreground">Sign in to create a named playlist.</p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default AddToPlaylistDialog;
