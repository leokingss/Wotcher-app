import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";

/** How many of a member's newest favourites and watched auctions the Marketplace filter covers. */
export const FAVORITES_LIMIT = 200;

/** The signed-in member's favourite items and watched auctions, saved to their account. */
export const useListingFavorites = () => {
  const { user } = useAuth();
  const qc = useQueryClient();
  const key = ["listing-favorites", user?.id ?? null];

  const { data } = useQuery({
    queryKey: key,
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("listing_favorites")
        .select("listing_id")
        .eq("user_id", user!.id)
        .order("created_at", { ascending: false })
        .order("listing_id", { ascending: false })
        .limit(FAVORITES_LIMIT);
      if (error) throw error;
      return (data ?? []).map((r) => r.listing_id);
    },
  });

  const done = () => {
    qc.invalidateQueries({ queryKey: key });
    qc.invalidateQueries({ queryKey: ["marketplace", "mine"] });
  };

  const add = useMutation({
    mutationFn: async (listingId: string) => {
      const { error } = await supabase
        .from("listing_favorites")
        .upsert({ user_id: user!.id, listing_id: listingId }, { onConflict: "user_id,listing_id", ignoreDuplicates: true });
      if (error) throw error;
    },
    onSuccess: done,
  });

  const remove = useMutation({
    mutationFn: async (listingId: string) => {
      const { error } = await supabase
        .from("listing_favorites")
        .delete()
        .eq("user_id", user!.id)
        .eq("listing_id", listingId);
      if (error) throw error;
    },
    onSuccess: done,
  });

  const ids = data ?? [];
  return { signedIn: !!user, ids, has: (listingId: string) => ids.includes(listingId), add, remove };
};
