import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "./useAuth";
import { isLibraryTrackId } from "@/lib/playerQueue";
import { nextTop10Rank } from "@/lib/musicLibrary";

export function useTrackSave(trackId: string | number | null | undefined) {
  const { user } = useAuth();
  const client = useQueryClient();
  const id = isLibraryTrackId(trackId) ? String(trackId) : null;
  const enabled = !!user && !!id;
  const query = useQuery({
    queryKey: ["track-save", user?.id, id], enabled,
    queryFn: async () => {
      const { data, error } = await supabase.from("track_saves").select("top10_rank").eq("user_id", user!.id).eq("track_id", id!).maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const mutation = useMutation({
    mutationFn: async (action: "bookmark" | "top10") => {
      if (!enabled) throw new Error("Sign in to save songs");
      const { data: existing, error: readError } = await supabase.from("track_saves").select("top10_rank").eq("user_id", user!.id).eq("track_id", id!).maybeSingle();
      if (readError) throw readError;
      if (action === "bookmark" && existing) {
        const { error } = await supabase.from("track_saves").delete().eq("user_id", user!.id).eq("track_id", id!);
        if (error) throw error;
        return { removed: true, rank: null };
      }
      let rank: number | null = null;
      if (action === "top10" && existing?.top10_rank == null) {
        const { data, error } = await supabase.from("track_saves").select("top10_rank").eq("user_id", user!.id).not("top10_rank", "is", null);
        if (error) throw error;
        rank = nextTop10Rank((data ?? []).map((r) => r.top10_rank));
        if (rank === null) throw new Error("Your Top 10 is full — remove a song first");
      }
      const { error } = await supabase.from("track_saves").upsert({ user_id: user!.id, track_id: id!, top10_rank: rank }, { onConflict: "user_id,track_id" });
      if (error) throw error;
      return { removed: false, rank };
    },
    onSuccess: async () => {
      await Promise.all(["track-save", "music-library", "my-top10"].map((key) => client.invalidateQueries({ queryKey: [key] })));
    },
  });
  return { saved: !!query.data, rank: query.data?.top10_rank ?? null, available: enabled, loading: query.isLoading || mutation.isPending, toggle: () => mutation.mutateAsync("bookmark"), toggleTop10: () => mutation.mutateAsync("top10") };
}
