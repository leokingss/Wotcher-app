import { FormEvent, useState } from "react";
import { ArrowLeft, ChevronRight, ListMusic, LogOut, Plus, Trash2, Users, X } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import EmptyState from "./EmptyState";
import SongCard from "./SongCard";
import { useMusicPlaylists } from "@/hooks/useMusicPlaylists";
import { useMusicPlaylistSongs } from "@/hooks/useMusicPlaylistSongs";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { canManageContributors, canRemoveSong } from "@/lib/sharedPlaylists";
import PlaylistContributorsDialog from "./PlaylistContributorsDialog";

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
  const { user } = useAuth();
  const [contributorsOpen, setContributorsOpen] = useState(false);
  const shared = !!selected && (selected.role !== "owner" || selected.contributorIds.length > 0);
  // Names of the people who added songs, shown only on shared playlists.
  const adderIds = [...new Set(Object.values(library.addedBy).filter(Boolean) as string[])].sort();
  const adders = useQuery({
    queryKey: ["playlist-adders", adderIds.join(",")],
    enabled: shared && adderIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase.from("profile_directory").select("id,username").in("id", adderIds);
      if (error) throw error;
      return Object.fromEntries((data ?? []).map((member) => [member.id, member.username])) as Record<string, string>;
    },
  });

  const removeSong = async (trackId: string, title: string) => {
    if (!selected) return;
    try {
      await playlists.removeFromPlaylist({ playlistId: selected.id, trackId });
      toast.success(`Removed “${title}”`);
    } catch (error: any) {
      toast.error(error?.message ?? "Couldn’t remove the song");
    }
  };

  const leavePlaylist = async () => {
    if (!selected || !user || !window.confirm(`Leave “${selected.name}”? The songs you added stay in it.`)) return;
    try {
      await playlists.removeContributor({ playlistId: selected.id, userId: user.id });
      closePlaylist();
      toast.success(`You left “${selected.name}”`);
    } catch (error: any) {
      toast.error(error?.message ?? "Couldn’t leave the playlist");
    }
  };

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
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-muted-foreground" data-testid="playlist-kind">
              {!selected || !shared ? "Your playlist" : selected.role === "owner"
                ? `Shared with ${selected.contributorIds.length} ${selected.contributorIds.length === 1 ? "friend" : "friends"}`
                : `Shared by @${selected.ownerName ?? "a friend"}`}
            </p>
            <h3 className="truncate text-lg font-bold">{selected?.name ?? "Playlist"}</h3>
          </div>
          {selected && canManageContributors(selected.role) && (
            <button type="button" onClick={() => setContributorsOpen(true)} className="neo-button-icon p-2.5" aria-label={`Choose who can add songs to ${selected.name}`}>
              <Users className="h-4 w-4" />
            </button>
          )}
          {selected?.role === "contributor" && (
            <button type="button" onClick={leavePlaylist} disabled={playlists.sharing} className="neo-button-icon p-2.5 text-muted-foreground" aria-label={`Leave playlist ${selected.name}`}>
              <LogOut className="h-4 w-4" />
            </button>
          )}
          {selected?.role === "owner" && (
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
                {shared && selected && (
                  <div className="flex items-center justify-between gap-2 px-2 pt-1 pb-2">
                    <p className="text-[11px] text-muted-foreground">
                      {library.addedBy[song.id] === user?.id ? "Added by you" : `Added by @${adders.data?.[library.addedBy[song.id] ?? ""] ?? "a member"}`}
                    </p>
                    {canRemoveSong(selected.role, user?.id, library.addedBy[song.id]) && (
                      <button
                        type="button"
                        onClick={() => removeSong(String(song.id), song.title)}
                        disabled={playlists.changing}
                        className="flex items-center gap-1 text-[11px] font-semibold text-muted-foreground"
                        aria-label={`Remove ${song.title} from this playlist`}
                      >
                        <X className="h-3 w-3" aria-hidden /> Remove
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
            {library.hasNextPage && (
              <button type="button" className="neo-button w-full rounded-xl py-3 text-sm" disabled={library.isFetchingNextPage} onClick={() => library.fetchNextPage()}>
                {library.isFetchingNextPage ? "Loading songs…" : "Load more songs"}
              </button>
            )}
          </>
        )}
        <PlaylistContributorsDialog playlist={selected ?? null} open={contributorsOpen && selected?.role === "owner"} onOpenChange={setContributorsOpen} />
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
        <EmptyState icon={ListMusic} title="No playlists yet" description="Create one here, or use Add to playlist on any song. Open a playlist to let friends add songs too." />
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
                <span className="block text-xs text-muted-foreground">
                  {playlist.trackIds.length} {playlist.trackIds.length === 1 ? "song" : "songs"}
                  {playlist.role === "contributor" ? ` · shared by @${playlist.ownerName ?? "a friend"}` : playlist.contributorIds.length ? ` · shared with ${playlist.contributorIds.length}` : ""}
                </span>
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
