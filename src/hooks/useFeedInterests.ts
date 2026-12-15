import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "./useAuth";
import { InterestMatch } from "@/lib/feedInterests";

// user_interests is newer than the generated database types, so it is read through an untyped client.
const db = supabase as unknown as SupabaseClient;

export interface UserInterests {
  interests: string;
  updated_at: string;
}

const interestsKey = (userId: string | undefined) => ["feed-interests", userId];

/** The signed-in member's own description of what they want to see. */
export const useFeedInterests = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: interestsKey(user?.id),
    enabled: !!user,
    queryFn: async (): Promise<UserInterests | null> => {
      const { data, error } = await db
        .from("user_interests")
        .select("interests, updated_at")
        .eq("user_id", user!.id)
        .maybeSingle();
      if (error) throw error;
      return (data as UserInterests | null) ?? null;
    },
  });

  const save = useMutation({
    mutationFn: async (text: string): Promise<UserInterests | null> => {
      if (!user) throw new Error("Sign in to save your interests");
      const trimmed = text.trim();
      if (!trimmed) {
        const { error } = await db.from("user_interests").delete().eq("user_id", user.id);
        if (error) throw error;
        return null;
      }
      const { data, error } = await db
        .from("user_interests")
        .upsert({ user_id: user.id, interests: trimmed })
        .select("interests, updated_at")
        .single();
      if (error) throw error;
      return data as UserInterests;
    },
    onSuccess: (data) => {
      queryClient.setQueryData(interestsKey(user?.id), data);
    },
  });

  return { interests: query.data ?? null, loading: query.isLoading, save };
};

/** AI verdicts for the given posts against the member's interests. */
export const useInterestMatches = (postIds: string[], interests: UserInterests | null, enabled: boolean) => {
  const { user } = useAuth();
  const ids = postIds.slice(0, 50);

  return useQuery({
    queryKey: ["feed-interest-matches", user?.id, interests?.updated_at, ids.join(",")],
    enabled: enabled && !!user && !!interests && ids.length > 0,
    staleTime: Infinity,
    retry: false,
    queryFn: async (): Promise<InterestMatch[]> => {
      const { data, error } = await supabase.functions.invoke("match-feed-interests", {
        body: { post_ids: ids },
      });
      if (error) {
        // The function explains the failure in its body; fall back to a plain message.
        let message = "Couldn't match posts to your interests right now.";
        try {
          const body = await (error as { context?: Response }).context?.json();
          if (typeof body?.error === "string") message = body.error;
        } catch {
          /* keep the fallback */
        }
        throw new Error(message);
      }
      return (data?.matches ?? []) as InterestMatch[];
    },
  });
};
