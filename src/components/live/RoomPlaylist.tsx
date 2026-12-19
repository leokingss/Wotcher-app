import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ListMusic, Pause, Play, Plus, Unlink, X } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import type { HangoutRoomRow } from "@/hooks/useHangout";
import { useMusicLibrary } from "@/hooks/useMusicLibrary";
import { useMusicPlaylists } from "@/hooks/useMusicPlaylists";
import { useMusicPlaylistSongs } from "@/hooks/useMusicPlaylistSongs";
import { PlayerTrack, usePlayer } from "@/hooks/usePlayer";
import { listeningPosition } from "@/lib/listening";
import { signMediaDeep } from "@/lib/mediaUrl";
import { canAddSongs, canRemoveSong, playlistRole, sharedPlaylistError } from "@/lib/sharedPlaylists";

const DEFAULT_COVER = "https://images.unsplash.com/photo-1493225457124-a3eb161ffa5f?w=200";

interface Props {
  roomId: string;
  room: HangoutRoomRow;
  isHost: boolean;
  /** People on camera always hear the music; people watching hear it once they turn sound on. */
  canHear: boolean;
  refresh: () => void | Promise<void>;
}

/**
 * The shared playlist linked to a Go Live Together broadcast: everyone sees it, the owner and
 * contributors add songs while live, and the host plays a song for the whole room.
 */
const RoomPlaylist = ({ roomId, room, isHost, canHear, refresh }: Props) => {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const { syncPlayback, stop, getAudio, track: currentTrack, hasAudio } = usePlayer();
  const playlistId = room.playlist_id;

  const meta = useQuery({
    queryKey: ["room-playlist", playlistId],
    enabled: !!playlistId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("music_playlists")
        .select("id,name,user_id,music_playlist_members(user_id)")
        .eq("id", playlistId!)
        .maybeSingle();
      if (error) throw error;
      return data ? { id: data.id, name: data.name, ownerId: data.user_id, contributorIds: data.music_playlist_members.map((m) => m.user_id) } : null;
    },
  });
  const role = meta.data ? playlistRole(user?.id, meta.data.ownerId, meta.data.contributorIds) : "viewer";
  const library = useMusicPlaylistSongs(playlistId, !!playlistId, open ? 5_000 : 30_000);
  const mine = useMusicPlaylists();
  const ownSongs = useMusicLibrary(user?.id, "all", "", open && adding);
  const savedSongs = useMusicLibrary(user?.id, "saved", "", open && adding);

  const adderIds = [...new Set(Object.values(library.addedBy).filter(Boolean) as string[])].sort();
  const adders = useQuery({
    queryKey: ["playlist-adders", adderIds.join(",")],
    enabled: open && adderIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase.from("profile_directory").select("id,username").in("id", adderIds);
      if (error) throw error;
      return Object.fromEntries((data ?? []).map((member) => [member.id, member.username])) as Record<string, string>;
    },
  });

  // The song the host is playing for everyone.
  const syncId = playlistId ? room.sync_track_id : null;
  const trackQuery = useQuery({
    queryKey: ["listening-track", syncId],
    enabled: !!syncId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("tracks")
        .select("id,title,artist_id,audio_url,cover_url,duration_seconds")
        .eq("id", syncId!)
        .maybeSingle();
      if (error) throw error;
      if (!data) return null;
      const { data: artist } = await supabase.from("profile_directory").select("username,display_name").eq("id", data.artist_id).maybeSingle();
      const signed = await signMediaDeep(data);
      return {
        id: signed.id,
        title: signed.title,
        artist: artist?.display_name || artist?.username || "Artist",
        cover: signed.cover_url || DEFAULT_COVER,
        audioUrl: signed.audio_url,
        duration: signed.duration_seconds ?? 0,
      };
    },
  });
  const playerTrack = useMemo<PlayerTrack | null>(() => trackQuery.data ?? null, [trackQuery.data]);
  const length = trackQuery.data?.duration ?? 0;
  const roomRef = useRef(room);
  roomRef.current = room;
  const finished = () => length > 0 && listeningPosition(roomRef.current) > length + 1;

  // Follow the host: start, pause and move with them, and correct drift while the song plays.
  const started = useRef<string | null>(null);
  useEffect(() => {
    if (!canHear || !syncId || !playerTrack || playerTrack.id !== syncId) return;
    if (finished()) return;
    started.current = syncId;
    syncPlayback(playerTrack, listeningPosition(roomRef.current), room.sync_playing);
  }, [canHear, syncId, room.sync_revision, room.sync_playing, playerTrack, syncPlayback]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!canHear || !syncId || !room.sync_playing || !playerTrack || playerTrack.id !== syncId) return;
    const timer = window.setInterval(() => {
      if (!finished()) syncPlayback(playerTrack, listeningPosition(roomRef.current), true);
    }, 2000);
    return () => window.clearInterval(timer);
  }, [canHear, syncId, room.sync_revision, room.sync_playing, playerTrack, syncPlayback]); // eslint-disable-line react-hooks/exhaustive-deps

  // The room's music stops when it is unlinked, when sound is turned off and when the member leaves.
  const currentId = useRef<string | number | null>(null);
  currentId.current = currentTrack?.id ?? null;
  const silenceRoomMusic = useRef(() => {});
  silenceRoomMusic.current = () => {
    if (started.current && currentId.current === started.current) stop();
    started.current = null;
  };
  useEffect(() => { if (!canHear || !syncId) silenceRoomMusic.current(); }, [canHear, syncId]);
  useEffect(() => () => silenceRoomMusic.current(), []);

  const run = async (action: () => Promise<unknown>, done?: string) => {
    setBusy(true);
    try {
      await action();
      await refresh();
      if (done) toast.success(done);
    } catch (error: any) {
      toast.error(sharedPlaylistError(error?.message));
    } finally {
      setBusy(false);
    }
  };

  const setPlayback = async (trackId: string, playing: boolean, at: number) => {
    const { error } = await supabase.rpc("set_listening_playback", {
      _room: roomId, _track_id: trackId, _playing: playing, _position: Math.max(0, at),
    });
    if (error) throw error;
  };

  const playForEveryone = (trackId: string) => run(async () => {
    if (trackId !== syncId) return setPlayback(trackId, true, 0);
    const at = currentTrack?.id === syncId && hasAudio ? getAudio().currentTime || 0 : listeningPosition(room);
    await setPlayback(trackId, !room.sync_playing, finished() ? 0 : at);
  });

  // When the host's song ends, the next one in the playlist starts for everyone.
  const songsRef = useRef(library.songs);
  songsRef.current = library.songs;
  useEffect(() => {
    if (!isHost || !syncId) return;
    const audio = getAudio();
    const onEnded = () => {
      const songs = songsRef.current;
      const next = songs[songs.findIndex((song) => song.id === syncId) + 1];
      (next ? setPlayback(String(next.id), true, 0) : setPlayback(syncId, false, 0)).then(() => refresh()).catch(() => {});
    };
    audio.addEventListener("ended", onEnded);
    return () => audio.removeEventListener("ended", onEnded);
  }, [isHost, syncId, getAudio]); // eslint-disable-line react-hooks/exhaustive-deps

  const link = (id: string | null) => run(async () => {
    const { error } = await supabase
      .from("live_rooms")
      .update({ playlist_id: id, sync_track_id: null, sync_playing: false })
      .eq("id", roomId);
    if (error) throw error;
  }, id ? "Playlist linked — everyone here can see it" : "Playlist unlinked");

  const addSong = (trackId: string, title: string) => run(async () => {
    await mine.addToPlaylist({ playlistId: playlistId!, trackId });
    await library.refetch();
  }, `Added “${title}”`);

  const removeSong = (trackId: string, title: string) => run(async () => {
    await mine.removeFromPlaylist({ playlistId: playlistId!, trackId });
    await library.refetch();
  }, `Removed “${title}”`);

  if (!playlistId && !isHost) return null;

  const inPlaylist = new Set(library.songs.map((song) => String(song.id)));
  const candidates = [...ownSongs.songs, ...savedSongs.songs]
    .filter((song, index, all) => all.findIndex((other) => other.id === song.id) === index)
    .filter((song) => !inPlaylist.has(String(song.id)));
  const nowPlaying = syncId && room.sync_playing ? trackQuery.data?.title : null;

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="shrink-0 max-w-[60%] px-2.5 py-1.5 rounded-full bg-white/10 ring-1 ring-white/10 text-white text-[11px] font-semibold flex items-center gap-1.5"
        data-testid="together-playlist-chip"
        aria-label={playlistId ? `Open the playlist${nowPlaying ? `, now playing ${nowPlaying}` : ""}` : "Link a playlist to this broadcast"}
      >
        <ListMusic className="w-3.5 h-3.5 text-primary shrink-0" aria-hidden />
        <span className="truncate">{!playlistId ? "Link a playlist" : nowPlaying ? `Playing · ${nowPlaying}` : meta.data?.name ?? "Playlist"}</span>
      </button>

      <Dialog open={open} onOpenChange={(next) => { setOpen(next); if (!next) setAdding(false); }}>
        <DialogContent className="neo-card border-0 max-w-md w-[95vw] rounded-3xl p-4 max-h-[85dvh] overflow-y-auto">
          {!playlistId ? (
            <>
              <DialogHeader>
                <DialogTitle>Link a playlist</DialogTitle>
                <DialogDescription>Everyone in this broadcast will see the playlist while you're live, and you can play its songs for the room.</DialogDescription>
              </DialogHeader>
              <div className="space-y-2" data-testid="together-playlist-choices">
                {mine.isLoading ? (
                  <p role="status" className="text-xs text-muted-foreground">Loading your playlists…</p>
                ) : mine.playlists.length === 0 ? (
                  <p className="text-xs text-muted-foreground">You have no playlists yet. Create one from the Music tab on your profile.</p>
                ) : mine.playlists.map((playlist) => (
                  <button
                    key={playlist.id}
                    disabled={busy}
                    onClick={() => link(playlist.id)}
                    aria-label={`Link ${playlist.name}`}
                    className="neo-button flex w-full items-center gap-3 rounded-2xl p-3 text-left"
                  >
                    <ListMusic className="h-5 w-5 shrink-0 text-primary" aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{playlist.name}</span>
                      <span className="block text-xs text-muted-foreground">
                        {playlist.trackIds.length} {playlist.trackIds.length === 1 ? "song" : "songs"}
                        {playlist.role === "contributor" ? ` · shared by @${playlist.ownerName ?? "a friend"}` : ""}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            </>
          ) : (
            <>
              <DialogHeader>
                <DialogTitle>{meta.data?.name ?? "Playlist"}</DialogTitle>
                <DialogDescription>
                  {isHost ? "Tap a song to play it for everyone in the broadcast." : "The host plays songs from this playlist for everyone."}
                  {canAddSongs(role) ? " You can add songs while it's live." : ""}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-1.5" data-testid="together-playlist-songs" aria-live="polite">
                {library.isLoading ? (
                  <p role="status" className="text-xs text-muted-foreground">Loading songs…</p>
                ) : library.isError ? (
                  <div role="alert" className="space-y-2 text-xs">
                    <p>The playlist couldn't be loaded.</p>
                    <button className="action-button px-3 py-1.5" onClick={() => library.refetch()}>Try again</button>
                  </div>
                ) : library.songs.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No songs yet.</p>
                ) : library.songs.map((song) => {
                  const id = String(song.id);
                  const current = id === syncId;
                  const addedBy = library.addedBy[id];
                  return (
                    <div key={id} className={`flex items-center gap-3 rounded-xl p-2 ${current ? "neo-card-inset" : ""}`} data-testid={`together-song-${song.title}`}>
                      <img src={song.cover} alt="" className="h-10 w-10 shrink-0 rounded-lg object-cover" />
                      <div className="min-w-0 flex-1">
                        <p className={`truncate text-sm font-semibold ${current ? "text-primary" : ""}`}>{song.title}</p>
                        <p className="truncate text-[11px] text-muted-foreground">
                          {song.artist} · added by {addedBy === user?.id ? "you" : `@${adders.data?.[addedBy ?? ""] ?? "a member"}`}
                          {current ? (room.sync_playing ? " · playing for everyone" : " · paused") : ""}
                        </p>
                      </div>
                      {isHost && (
                        <button
                          disabled={busy}
                          onClick={() => playForEveryone(id)}
                          className="neo-button-icon p-2"
                          aria-label={current && room.sync_playing ? `Pause ${song.title} for everyone` : `Play ${song.title} for everyone`}
                        >
                          {current && room.sync_playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                        </button>
                      )}
                      {canRemoveSong(role, user?.id, addedBy) && !current && (
                        <button disabled={busy} onClick={() => removeSong(id, song.title)} className="neo-button-icon p-2 text-muted-foreground" aria-label={`Remove ${song.title} from the playlist`}>
                          <X className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              {canAddSongs(role) && (
                <div className="space-y-2 border-t border-border/50 pt-3">
                  <button onClick={() => setAdding((on) => !on)} aria-expanded={adding} className="action-button px-3 py-1.5 text-xs flex items-center gap-1.5">
                    <Plus className="h-4 w-4" aria-hidden /> Add a song
                  </button>
                  {adding && (
                    <div className="max-h-48 space-y-1.5 overflow-y-auto" data-testid="together-song-choices">
                      {ownSongs.isLoading || savedSongs.isLoading ? (
                        <p role="status" className="text-xs text-muted-foreground">Loading your songs…</p>
                      ) : candidates.length === 0 ? (
                        <p className="text-xs text-muted-foreground">Your uploaded and saved songs are all in this playlist already, or you have none yet.</p>
                      ) : candidates.map((song) => (
                        <div key={song.id} className="flex items-center gap-3 rounded-xl p-2">
                          <img src={song.cover} alt="" className="h-9 w-9 shrink-0 rounded-lg object-cover" />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold">{song.title}</p>
                            <p className="truncate text-[11px] text-muted-foreground">{song.artist}</p>
                          </div>
                          <button disabled={busy} onClick={() => addSong(String(song.id), song.title)} className="action-button action-button-primary px-3 py-1.5 text-xs" aria-label={`Add ${song.title} to the playlist`}>
                            Add
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {isHost && (
                <button disabled={busy} onClick={() => link(null)} className="action-button px-3 py-1.5 text-xs flex items-center gap-1.5 self-start text-muted-foreground">
                  <Unlink className="h-4 w-4" aria-hidden /> Unlink this playlist
                </button>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
};

export default RoomPlaylist;
