import { signMediaDeep } from "@/lib/mediaUrl";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { FeaturedSong } from "@/data/mockProfile";

const FALLBACK_COVER = "https://images.unsplash.com/photo-1493225457124-a3eb161ffa5f?w=200&h=200&fit=crop";

/**
 * Top saved tracks (by top10_rank) for any profile user — used to render
 * "featured" songs on non-artist profiles. Default limit = 2.
 */
export const useUserTopSaves = (userId?: string | null, limit = 2): FeaturedSong[] => {
  const query = useQuery({
    queryKey: ["my-top10", userId, "preview", limit], enabled: !!userId,
    queryFn: async () => {
      const { data: rawSaves, error } = await supabase
        .from("track_saves")
        .select("top10_rank, tracks:track_id ( id, title, audio_url, cover_url, artist_id, profiles:artist_id ( username, display_name ) )")
        .eq("user_id", userId)
        .not("top10_rank", "is", null)
        .order("top10_rank", { ascending: true })
        .limit(limit);
      if (error) throw error;
      const data = await signMediaDeep((rawSaves ?? []) as any[]);
      const items: FeaturedSong[] = (data ?? [])
        .filter((r: any) => r.tracks)
        .map((r: any) => ({
          id: r.tracks.id,
          title: r.tracks.title,
          artist: r.tracks.profiles?.display_name ?? r.tracks.profiles?.username ?? "Artist",
          cover: r.tracks.cover_url ?? FALLBACK_COVER,
          audioUrl: r.tracks.audio_url,
        }));
      return items;
    },
  });
  return query.data ?? [];
};
