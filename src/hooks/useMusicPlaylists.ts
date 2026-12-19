import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { isValidPlaylistName, normalizePlaylistName } from "@/lib/personalPlaylists";
import { PlaylistRole, playlistRole, sharedPlaylistError } from "@/lib/sharedPlaylists";
import { useAuth } from "./useAuth";

export interface MusicPlaylist {
  id: string;
  name: string;
  createdAt: string;
  trackIds: string[];
  ownerId: string;
  /** The owner's name, for playlists shared with this member. */
  ownerName: string | null;
  /** Friends the owner allowed to add songs. */
  contributorIds: string[];
  role: PlaylistRole;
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
        .select("id,name,created_at,user_id,music_playlist_tracks(track_id),music_playlist_members(user_id)")
        .order("created_at", { ascending: false })
        .order("id");
      if (error) throw error;
      // A playlist linked to a live broadcast is readable too, but it is not one of this member's.
      const mine = (data ?? [])
        .map((playlist) => ({
          playlist,
          contributorIds: playlist.music_playlist_members.map((entry) => entry.user_id),
        }))
        .filter(({ playlist, contributorIds }) => playlistRole(user!.id, playlist.user_id, contributorIds) !== "viewer");
      const ownerIds = [...new Set(mine.map(({ playlist }) => playlist.user_id).filter((id) => id !== user!.id))];
      const { data: owners } = ownerIds.length
        ? await supabase.from("profile_directory").select("id,username").in("id", ownerIds)
        : { data: [] as { id: string; username: string }[] };
      const names = new Map((owners ?? []).map((owner) => [owner.id, owner.username]));
      return mine.map(({ playlist, contributorIds }) => ({
        id: playlist.id,
        name: playlist.name,
        createdAt: playlist.created_at,
        trackIds: playlist.music_playlist_tracks.map((entry) => entry.track_id),
        ownerId: playlist.user_id,
        ownerName: names.get(playlist.user_id) ?? null,
        contributorIds,
        role: playlistRole(user!.id, playlist.user_id, contributorIds),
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
      const { data, error } = await supabase
        .from("music_playlist_tracks")
        .delete()
        .eq("playlist_id", playlistId)
        .eq("track_id", trackId)
        .select("track_id");
      if (error) throw error;
      if (!data?.length) throw new Error("Only the owner or the person who added this song can remove it");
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

  const addContributor = useMutation({
    mutationFn: async ({ playlistId, userId }: { playlistId: string; userId: string }) => {
      const { error } = await supabase.rpc("add_playlist_contributor", { _playlist: playlistId, _user: userId });
      if (error) throw new Error(sharedPlaylistError(error.message));
    },
    onSuccess: invalidate,
  });

  // The owner removes a friend, or a contributor leaves by naming themselves.
  const removeContributor = useMutation({
    mutationFn: async ({ playlistId, userId }: { playlistId: string; userId: string }) => {
      const { error } = await supabase.rpc("remove_playlist_contributor", { _playlist: playlistId, _user: userId });
      if (error) throw new Error(sharedPlaylistError(error.message));
    },
    onSuccess: invalidate,
  });

  return {
    ...query,
    addContributor: addContributor.mutateAsync,
    removeContributor: removeContributor.mutateAsync,
    sharing: addContributor.isPending || removeContributor.isPending,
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
