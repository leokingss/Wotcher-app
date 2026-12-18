import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";

export interface ListeningReaction {
  id: string;
  user_id: string;
  emoji: string;
}

/** Live reactions for one saved listening room; nothing is simulated locally. */
export const useListeningReactions = (roomId: string, canReact: boolean) => {
  const { user } = useAuth();
  const [reactions, setReactions] = useState<ListeningReaction[]>([]);
  const timers = useRef<number[]>([]);

  const show = useCallback((row: ListeningReaction) => {
    setReactions((old) => old.some((r) => r.id === row.id) ? old : [...old, row].slice(-24));
    const timer = window.setTimeout(() => {
      setReactions((old) => old.filter((r) => r.id !== row.id));
    }, 2600);
    timers.current.push(timer);
  }, []);

  useEffect(() => {
    const channel = supabase
      .channel(`listening-reactions-${roomId}-${Math.random().toString(36).slice(2)}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "listening_reactions", filter: `room_id=eq.${roomId}` },
        (payload) => show(payload.new as ListeningReaction),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
      timers.current.forEach(window.clearTimeout);
      timers.current = [];
    };
  }, [roomId, show]);

  const react = useCallback(async (emoji: string) => {
    if (!user || !canReact) throw new Error("Join the room to react");
    const { data, error } = await supabase
      .from("listening_reactions")
      .insert({ room_id: roomId, user_id: user.id, emoji })
      .select("id, user_id, emoji")
      .single();
    if (error) throw error;
    show(data as ListeningReaction);
  }, [roomId, user, canReact, show]);

  return { reactions, react };
};
