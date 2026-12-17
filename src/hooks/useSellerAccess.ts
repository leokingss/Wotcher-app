import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export const sellerAccessKey = (userId?: string | null) => ["seller-access", userId ?? null] as const;

/** The member's seller verification and whether they may list items right now (decided by the database). */
export const useSellerAccess = (userId?: string | null) =>
  useQuery({
    queryKey: sellerAccessKey(userId),
    enabled: !!userId,
    queryFn: async () => {
      const [verification, allowed] = await Promise.all([
        supabase.from("seller_verifications").select("id, status, reviewer_notes, updated_at").eq("user_id", userId!).maybeSingle(),
        supabase.rpc("can_list_items", { _user_id: userId! }),
      ]);
      if (verification.error) throw verification.error;
      if (allowed.error) throw allowed.error;
      return { verification: verification.data, canList: allowed.data === true };
    },
  });
