import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "./useAuth";
import { isLibraryTrackId } from "@/lib/playerQueue";
import { nextSongReaction, type SongReaction } from "@/lib/musicLibrary";
export function useSongReactions(trackId: string | number) {
  const { user } = useAuth();
  const client = useQueryClient();
  const id = isLibraryTrackId(trackId) ? String(trackId) : null;
  const query = useQuery({
    queryKey: ["song-reactions", id, user?.id], enabled: !!id,
    queryFn: async () => {
      const [likes, dislikes, own] = await Promise.all([
        supabase.from("track_reactions").select("track_id", { count: "exact", head: true }).eq("track_id", id!).eq("kind", "like"),
        supabase.from("track_reactions").select("track_id", { count: "exact", head: true }).eq("track_id", id!).eq("kind", "dislike"),
        user ? supabase.from("track_reactions").select("kind").eq("track_id", id!).eq("user_id", user.id).maybeSingle() : Promise.resolve({ data: null, error: null }),
      ]);
      if (likes.error || dislikes.error || own.error) throw likes.error || dislikes.error || own.error;
      return { likes: likes.count ?? 0, dislikes: dislikes.count ?? 0, own: (own.data?.kind as SongReaction) ?? null };
    },
  });
  const mutation = useMutation({
    mutationFn: async (selected: SongReaction) => {
      if (!user || !id) throw new Error("Sign in to react to songs");
      const { data, error: readError } = await supabase.from("track_reactions").select("kind").eq("track_id", id).eq("user_id", user.id).maybeSingle();
      if (readError) throw readError;
      const next = nextSongReaction((data?.kind as SongReaction) ?? null, selected);
      const { error } = next ? await supabase.from("track_reactions").upsert({ track_id: id, user_id: user.id, kind: next }, { onConflict: "track_id,user_id" }) : await supabase.from("track_reactions").delete().eq("track_id", id).eq("user_id", user.id);
      if (error) throw error;
    },
    onSuccess: () => client.invalidateQueries({ queryKey: ["song-reactions", id] }),
  });
  return { ...query, react: mutation.mutateAsync, pending: mutation.isPending };
}
