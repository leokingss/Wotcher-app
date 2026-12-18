import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { isValidPlaylistName, normalizePlaylistName } from "@/lib/personalPlaylists";
import { useAuth } from "./useAuth";

export interface MusicPlaylist {
  id: string;
  name: string;
  createdAt: string;
  trackIds: string[];
}

export function useMusicPlaylists() {
  const { user } = useAuth();
  const client = useQueryClient();

  const query = useQuery({
    queryKey: ["music-playlists", user?.id],
    enabled: !!user,
    queryFn: async (): Promise<MusicPlaylist[]> => {
      const { data, error } = await supabase
        .from("music_playlists")
        .select("id,name,created_at,music_playlist_tracks(track_id)")
        .eq("user_id", user!.id)
        .order("created_at", { ascending: false })
        .order("id");
      if (error) throw error;
      return (data ?? []).map((playlist) => ({
        id: playlist.id,
        name: playlist.name,
        createdAt: playlist.created_at,
        trackIds: playlist.music_playlist_tracks.map((entry) => entry.track_id),
      }));
    },
  });

  const invalidate = async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: ["music-playlists"] }),
      client.invalidateQueries({ queryKey: ["music-playlist-songs"] }),
    ]);
  };

  const create = useMutation({
    mutationFn: async (rawName: string) => {
      if (!user) throw new Error("Sign in to create a playlist");
      if (!isValidPlaylistName(rawName)) throw new Error("Enter a playlist name between 1 and 60 characters");
      const name = normalizePlaylistName(rawName);
      const { data, error } = await supabase
        .from("music_playlists")
        .insert({ user_id: user.id, name })
        .select("id,name,created_at")
        .single();
      if (error?.code === "23505") throw new Error("You already have a playlist with that name");
      if (error) throw error;
      return data;
    },
    onSuccess: invalidate,
  });

  const add = useMutation({
    mutationFn: async ({ playlistId, trackId }: { playlistId: string; trackId: string }) => {
      if (!user) throw new Error("Sign in to add songs to a playlist");
      const { error } = await supabase
        .from("music_playlist_tracks")
        .upsert({ playlist_id: playlistId, track_id: trackId }, { onConflict: "playlist_id,track_id", ignoreDuplicates: true });
      if (error) throw error;
    },
    onSuccess: invalidate,
  });

  const remove = useMutation({
    mutationFn: async ({ playlistId, trackId }: { playlistId: string; trackId: string }) => {
      if (!user) throw new Error("Sign in to change a playlist");
      const { error } = await supabase
        .from("music_playlist_tracks")
        .delete()
        .eq("playlist_id", playlistId)
        .eq("track_id", trackId);
      if (error) throw error;
    },
    onSuccess: invalidate,
  });

  const removePlaylist = useMutation({
    mutationFn: async (playlistId: string) => {
      if (!user) throw new Error("Sign in to delete a playlist");
      const { error } = await supabase
        .from("music_playlists")
        .delete()
        .eq("id", playlistId)
        .eq("user_id", user.id);
      if (error) throw error;
    },
    onSuccess: invalidate,
  });

  return {
    ...query,
    playlists: query.data ?? [],
    createPlaylist: create.mutateAsync,
    addToPlaylist: add.mutateAsync,
    removeFromPlaylist: remove.mutateAsync,
    deletePlaylist: removePlaylist.mutateAsync,
    creating: create.isPending,
    changing: add.isPending || remove.isPending,
    deleting: removePlaylist.isPending,
  };
}
