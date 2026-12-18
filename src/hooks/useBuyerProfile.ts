import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { BuyerDetails } from "@/lib/buyerProfile";

export interface BuyerProfileRow extends BuyerDetails {
  user_id: string;
  updated_at: string;
}

export const buyerProfileKey = (userId?: string | null) => ["buyer-profile", userId ?? null];

/** The member's own name and contact details for buying. */
export const useBuyerProfile = (userId?: string | null) => {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: buyerProfileKey(userId),
    enabled: !!userId,
    queryFn: async (): Promise<BuyerProfileRow | null> => {
      const { data, error } = await supabase
        .from("buyer_profiles")
        .select("user_id, full_name, email, phone, updated_at")
        .eq("user_id", userId!)
        .maybeSingle();
      if (error) throw error;
      return (data as BuyerProfileRow) ?? null;
    },
  });

  const save = async (details: BuyerDetails) => {
    const { error } = await supabase
      .from("buyer_profiles")
      .upsert({ user_id: userId!, ...details } as any, { onConflict: "user_id" });
    if (!error) await queryClient.invalidateQueries({ queryKey: buyerProfileKey(userId) });
    return { error };
  };

  return { profile: query.data ?? null, loading: query.isLoading, error: query.error, refetch: query.refetch, save };
};
