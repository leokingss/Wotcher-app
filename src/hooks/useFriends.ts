import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export interface Friend { id: string; username: string; display_name: string | null; avatar_url: string | null }

/** A member's friends: people they follow and people who follow them. */
export const useFriends = (userId: string | undefined, enabled: boolean) =>
  useQuery({
    queryKey: ["friends", userId],
    enabled: !!userId && enabled,
    queryFn: async (): Promise<Friend[]> => {
      const [following, followers] = await Promise.all([
        supabase.rpc("profile_follow_list", { _user_id: userId!, _type: "following" }),
        supabase.rpc("profile_follow_list", { _user_id: userId!, _type: "followers" }),
      ]);
      if (following.error || followers.error) throw new Error("load failed");
      const seen = new Map<string, Friend>();
      [...(following.data ?? []), ...(followers.data ?? [])].forEach((m: any) => { if (m.id !== userId) seen.set(m.id, m); });
      return [...seen.values()].sort((a, b) => a.username.localeCompare(b.username));
    },
  });
