import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";

export interface AuctionReminder {
  listing_id: string;
  minutes_before: number;
  remind_at: string;
  sent_at: string | null;
}

/** The signed-in member's auction reminders, saved to their account. */
export const useAuctionReminders = () => {
  const { user } = useAuth();
  const qc = useQueryClient();
  const key = ["auction-reminders", user?.id ?? null];

  const { data } = useQuery({
    queryKey: key,
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("auction_reminders")
        .select("listing_id, minutes_before, remind_at, sent_at")
        .eq("user_id", user!.id)
        .is("sent_at", null);
      if (error) throw error;
      return (data ?? []) as AuctionReminder[];
    },
  });

  const save = useMutation({
    mutationFn: async ({ listingId, minutes }: { listingId: string; minutes: number }) => {
      const { error } = await supabase
        .from("auction_reminders")
        .upsert(
          { user_id: user!.id, listing_id: listingId, minutes_before: minutes, remind_at: new Date().toISOString() },
          { onConflict: "user_id,listing_id" },
        );
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: key }),
  });

  const remove = useMutation({
    mutationFn: async (listingId: string) => {
      const { error } = await supabase
        .from("auction_reminders")
        .delete()
        .eq("user_id", user!.id)
        .eq("listing_id", listingId);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: key }),
  });

  const byListing = new Map((data ?? []).map((r) => [r.listing_id, r]));
  return { signedIn: !!user, byListing, save, remove };
};
