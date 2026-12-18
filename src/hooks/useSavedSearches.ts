import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { SAVED_SEARCH_LIMIT, type SavedSearch, type SavedSearchCriteria } from "@/lib/savedSearches";

/** The signed-in member's saved Marketplace searches and their alert switches. */
export const useSavedSearches = () => {
  const { user } = useAuth();
  const qc = useQueryClient();
  const key = ["saved-market-searches", user?.id ?? null];

  const query = useQuery({
    queryKey: key,
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("saved_market_searches")
        .select("id, category, listing_type, min_price, max_price, time_left, alerts_enabled, created_at")
        .eq("user_id", user!.id)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(SAVED_SEARCH_LIMIT);
      if (error) throw error;
      return (data ?? []) as unknown as SavedSearch[];
    },
  });

  const done = () => qc.invalidateQueries({ queryKey: key });

  const add = useMutation({
    mutationFn: async (c: SavedSearchCriteria) => {
      const { error } = await supabase.from("saved_market_searches").insert({ ...c, user_id: user!.id });
      // Saving the same search twice is not an error for the member.
      if (error && error.code !== "23505") throw error;
    },
    onSuccess: done,
  });

  const setAlerts = useMutation({
    mutationFn: async ({ id, on }: { id: string; on: boolean }) => {
      const { error } = await supabase.from("saved_market_searches").update({ alerts_enabled: on }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: done,
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("saved_market_searches").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: done,
  });

  return {
    signedIn: !!user,
    searches: query.data ?? [],
    isLoading: !!user && query.isLoading,
    isError: query.isError,
    refetch: query.refetch,
    add, setAlerts, remove,
  };
};
