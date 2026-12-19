import { useInfiniteQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { signMediaDeep } from "@/lib/mediaUrl";
import { formatClock } from "@/lib/playerQueue";
import type { LibrarySong } from "./useMusicLibrary";
import { useAuth } from "./useAuth";

const PAGE = 20;

export function useMusicPlaylistSongs(playlistId: string | null, enabled = true, refetchInterval?: number) {
  const { user } = useAuth();
  const query = useInfiniteQuery({
    queryKey: ["music-playlist-songs", user?.id, playlistId],
    enabled: enabled && !!user && !!playlistId,
    initialPageParam: 0,
    refetchInterval,
    queryFn: async ({ pageParam }) => {
      const columns = "id,title,artist_id,audio_url,cover_url,duration_seconds,release_type,is_featured,created_at";
      const { data, error } = await supabase
        .from("music_playlist_tracks")
        .select(`added_at,added_by,track:tracks!inner(${columns})`)
        .eq("playlist_id", playlistId!)
        .order("added_at", { ascending: false })
        .order("track_id")
        .range(pageParam, pageParam + PAGE - 1);
      if (error) throw error;

      const rows = (data ?? []).map((entry) => entry.track);
      const addedBy = Object.fromEntries((data ?? []).map((entry) => [entry.track.id, entry.added_by]));
      const artistIds = [...new Set(rows.map((track) => track.artist_id))];
      const { data: artists, error: artistError } = artistIds.length
        ? await supabase.from("profile_directory").select("id,username,display_name").in("id", artistIds)
        : { data: [], error: null };
      if (artistError) throw artistError;
      const names = new Map((artists ?? []).map((artist) => [artist.id, artist.display_name || artist.username]));
      const signed = await signMediaDeep(rows);
      const songs: LibrarySong[] = signed.map((track) => ({
        id: track.id,
        title: track.title,
        artistId: track.artist_id,
        artist: names.get(track.artist_id) || "Artist",
        cover: track.cover_url || "https://images.unsplash.com/photo-1493225457124-a3eb161ffa5f?w=200",
        audioUrl: track.audio_url,
        duration: formatClock(track.duration_seconds ?? 0),
        likes: 0,
        comments: 0,
        isFeatured: track.is_featured,
      }));
      return { songs, addedBy, next: rows.length === PAGE ? pageParam + rows.length : undefined };
    },
    getNextPageParam: (last) => last.next,
  });

  return {
    ...query,
    songs: query.data?.pages.flatMap((page) => page.songs) ?? [],
    /** Who added each song, by song id. */
    addedBy: Object.assign({}, ...(query.data?.pages.map((page) => page.addedBy) ?? [])) as Record<string, string | null>,
  };
}
