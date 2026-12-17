import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "./useAuth";
import { signMediaDeep } from "@/lib/mediaUrl";
import { literalMusicSearch, musicFilterRule } from "@/lib/musicLibrary";
import type { PlaylistItem } from "@/data/mockProfile";
import { formatClock } from "@/lib/playerQueue";

const PAGE = 20;
export type LibrarySong = PlaylistItem & { isFeatured: boolean; artistId: string };
export function useMusicLibrary(profileId: string | null | undefined, filter: string, search: string, enabled: boolean) {
  const { user } = useAuth();
  const client = useQueryClient();
  const query = useInfiniteQuery({
    queryKey: ["music-library", user?.id, profileId, filter, search],
    enabled: enabled && !!profileId, initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      const columns = "id,title,artist_id,audio_url,cover_url,duration_seconds,release_type,is_featured,created_at";
      const needle = literalMusicSearch(search);
      let rows: any[];
      if (filter === "saved") {
        let request = supabase.from("track_saves").select(`created_at,track:tracks!inner(${columns})`).eq("user_id", user!.id).order("created_at", { ascending: false }).order("track_id");
        if (needle) request = request.ilike("tracks.title", `%${needle}%`);
        const { data, error } = await request.range(pageParam, pageParam + PAGE - 1);
        if (error) throw error;
        rows = (data ?? []).map((r: any) => r.track);
      } else {
        let request = supabase.from("tracks").select(columns).eq("artist_id", profileId!).order("created_at", { ascending: false }).order("id");
        const rule = musicFilterRule(filter);
        if (rule.releaseType) request = request.eq("release_type", rule.releaseType);
        if (rule.featured) request = request.eq("is_featured", true);
        if (needle) request = request.ilike("title", `%${needle}%`);
        const { data, error } = await request.range(pageParam, pageParam + PAGE - 1);
        if (error) throw error;
        rows = data ?? [];
      }
      const artistIds = [...new Set(rows.map((r) => r.artist_id))];
      const { data: artists, error: artistError } = artistIds.length ? await supabase.from("profile_directory").select("id,username,display_name").in("id", artistIds) : { data: [], error: null };
      if (artistError) throw artistError;
      const names = new Map((artists ?? []).map((a) => [a.id, a.display_name || a.username]));
      const signed = await signMediaDeep(rows);
      const songs: LibrarySong[] = signed.map((t) => ({ id: t.id, title: t.title, artistId: t.artist_id, artist: names.get(t.artist_id) || "Artist", cover: t.cover_url || "https://images.unsplash.com/photo-1493225457124-a3eb161ffa5f?w=200", audioUrl: t.audio_url, duration: formatClock(t.duration_seconds ?? 0), likes: 0, comments: 0, isFeatured: t.is_featured }));
      return { songs, next: rows.length ? pageParam + rows.length : undefined };
    },
    getNextPageParam: (last) => last.next,
  });
  const feature = useMutation({
    mutationFn: async ({ id, featured }: { id: string; featured: boolean }) => {
      if (!user) throw new Error("Sign in required");
      const { data, error } = await supabase.from("tracks").update({ is_featured: featured }).eq("id", id).eq("artist_id", user.id).select("id").single();
      if (error || !data) throw error || new Error("Could not update this song");
    },
    onSuccess: () => client.invalidateQueries({ queryKey: ["music-library"] }),
  });
  return { ...query, songs: query.data?.pages.flatMap((p) => p.songs) ?? [], feature };
}
