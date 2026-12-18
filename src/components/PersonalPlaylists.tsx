import { FormEvent, useState } from "react";
import { ArrowLeft, ChevronRight, ListMusic, Plus, Trash2 } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import EmptyState from "./EmptyState";
import SongCard from "./SongCard";
import { useMusicPlaylists } from "@/hooks/useMusicPlaylists";
import { useMusicPlaylistSongs } from "@/hooks/useMusicPlaylistSongs";

interface PersonalPlaylistsProps {
  openCommentsId: string | number | null;
  onToggleComments: (id: string | number) => void;
}

const PersonalPlaylists = ({ openCommentsId, onToggleComments }: PersonalPlaylistsProps) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [name, setName] = useState("");
  const playlists = useMusicPlaylists();
  const selectedId = searchParams.get("playlist");
  const selected = playlists.playlists.find((playlist) => playlist.id === selectedId);
  const library = useMusicPlaylistSongs(selectedId, !!selected);

  const closePlaylist = () => {
    setSearchParams((previous) => {
      const next = new URLSearchParams(previous);
      next.delete("playlist");
      return next;
    });
  };

  const openPlaylist = (id: string) => {
    setSearchParams((previous) => {
      const next = new URLSearchParams(previous);
      next.set("playlist", id);
      return next;
    });
  };

  const createPlaylist = async (event: FormEvent) => {
    event.preventDefault();
    try {
      const playlist = await playlists.createPlaylist(name);
      setName("");
      toast.success(`Created “${playlist.name}”`);
    } catch (error: any) {
      toast.error(error?.message ?? "Couldn’t create the playlist");
    }
  };

  const deletePlaylist = async () => {
    if (!selected || !window.confirm(`Delete “${selected.name}”? This won’t remove songs from Saved or My Top 10.`)) return;
    try {
      await playlists.deletePlaylist(selected.id);
      closePlaylist();
      toast.success(`Deleted “${selected.name}”`);
    } catch (error: any) {
      toast.error(error?.message ?? "Couldn’t delete the playlist");
    }
  };

  if (selectedId) {
    return (
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <button type="button" onClick={closePlaylist} className="neo-button-icon p-2.5" aria-label="Back to playlists">
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">Your playlist</p>
            <h3 className="truncate text-lg font-bold">{selected?.name ?? "Playlist"}</h3>
          </div>
          {selected && (
            <button type="button" onClick={deletePlaylist} disabled={playlists.deleting} className="neo-button-icon p-2.5 text-muted-foreground" aria-label={`Delete playlist ${selected.name}`}>
              <Trash2 className="h-4 w-4" />
            </button>
          )}
        </div>

        {playlists.isLoading ? (
          <p role="status" className="text-sm text-muted-foreground">Loading playlist…</p>
        ) : !selected ? (
          <EmptyState icon={ListMusic} title="Playlist not found" description="It may have been deleted." />
        ) : library.isLoading ? (
          <p role="status" className="text-sm text-muted-foreground">Loading songs…</p>
        ) : library.isError ? (
          <div role="alert" className="space-y-3 text-sm">
            <p>Couldn’t load this playlist.</p>
            <button type="button" className="neo-button px-4 py-2" onClick={() => library.refetch()}>Try again</button>
          </div>
        ) : library.songs.length === 0 ? (
          <EmptyState icon={ListMusic} title="No songs yet" description="Use Add to playlist on any song to start this collection." />
        ) : (
          <>
            {library.songs.map((song) => (
              <div key={song.id} data-testid={`playlist-song-${song.id}`}>
                <SongCard
                  {...song}
                  queue={library.songs}
                  isCommentsOpen={openCommentsId === song.id}
                  onToggleComments={() => onToggleComments(song.id)}
                  showAddToPlaylists
                />
              </div>
            ))}
            {library.hasNextPage && (
              <button type="button" className="neo-button w-full rounded-xl py-3 text-sm" disabled={library.isFetchingNextPage} onClick={() => library.fetchNextPage()}>
                {library.isFetchingNextPage ? "Loading songs…" : "Load more songs"}
              </button>
            )}
          </>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <form onSubmit={createPlaylist} className="neo-card flex gap-2 rounded-2xl p-3">
        <input
          aria-label="New playlist name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="New playlist name"
          maxLength={60}
          className="neo-input min-w-0 flex-1 px-3 py-2 text-sm"
        />
        <button type="submit" disabled={playlists.creating || !name.trim()} className="action-button action-button-primary flex items-center gap-1.5 px-4 text-sm">
          <Plus className="h-4 w-4" /> Create
        </button>
      </form>

      {playlists.isLoading ? (
        <p role="status" className="text-sm text-muted-foreground">Loading playlists…</p>
      ) : playlists.isError ? (
        <div role="alert" className="space-y-3 text-sm">
          <p>Couldn’t load your playlists.</p>
          <button type="button" className="neo-button px-4 py-2" onClick={() => playlists.refetch()}>Try again</button>
        </div>
      ) : playlists.playlists.length === 0 ? (
        <EmptyState icon={ListMusic} title="No playlists yet" description="Create one here, or use Add to playlist on any song." />
      ) : (
        <div className="space-y-2">
          {playlists.playlists.map((playlist) => (
            <button
              type="button"
              key={playlist.id}
              onClick={() => openPlaylist(playlist.id)}
              aria-label={`Open playlist ${playlist.name}`}
              className="neo-card flex w-full items-center gap-3 rounded-2xl p-4 text-left"
            >
              <span className="neo-button-icon flex h-11 w-11 shrink-0 items-center justify-center">
                <ListMusic className="h-5 w-5 text-primary" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{playlist.name}</span>
                <span className="block text-xs text-muted-foreground">{playlist.trackIds.length} {playlist.trackIds.length === 1 ? "song" : "songs"}</span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

export default PersonalPlaylists;
