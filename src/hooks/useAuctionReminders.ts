import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import type { ReminderKind } from "@/lib/auctionReminders";

export interface AuctionReminder {
  listing_id: string;
  kind: ReminderKind;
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
        .select("listing_id, kind, minutes_before, remind_at, sent_at")
        .eq("user_id", user!.id)
        .is("sent_at", null);
      if (error) throw error;
      return (data ?? []) as AuctionReminder[];
    },
  });

  const save = useMutation({
    mutationFn: async ({ listingId, minutes, kind = "end" }: { listingId: string; minutes: number; kind?: ReminderKind }) => {
      const { error } = await supabase
        .from("auction_reminders")
        .upsert(
          { user_id: user!.id, listing_id: listingId, kind, minutes_before: minutes, remind_at: new Date().toISOString() },
          { onConflict: "user_id,listing_id,kind" },
        );
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: key }),
  });

  const remove = useMutation({
    /** Removes the closing reminder, or the kind named; "all" clears both. */
    mutationFn: async (arg: string | { listingId: string; kind: ReminderKind | "all" }) => {
      const listingId = typeof arg === "string" ? arg : arg.listingId;
      const kind = typeof arg === "string" ? "end" : arg.kind;
      let q = supabase
        .from("auction_reminders")
        .delete()
        .eq("user_id", user!.id)
        .eq("listing_id", listingId);
      if (kind !== "all") q = q.eq("kind", kind);
      const { error } = await q;
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: key }),
  });

  const rows = data ?? [];
  /** Closing reminders, one per auction. */
  const byListing = new Map(rows.filter((r) => r.kind === "end").map((r) => [r.listing_id, r]));
  const startByListing = new Map(rows.filter((r) => r.kind === "start").map((r) => [r.listing_id, r]));
  return { signedIn: !!user, byListing, startByListing, save, remove };
};
