import { signMediaDeep, signedQuery } from "@/lib/mediaUrl";
import { useEffect, useState, useCallback, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import type { ListingRef } from "@/lib/itemChat";
import { privateMessageError } from "@/lib/messageContacts";

export interface DMMessage {
  id: string;
  conversation_id: string;
  sender_id: string;
  body: string | null;
  media_url: string | null;
  media_type: "text" | "voice" | "image" | "video";
  duration_seconds: number | null;
  created_at: string;
  listing_ref?: unknown;
}

export const useConversation = (conversationId: string | undefined) => {
  const { user } = useAuth();
  const [messages, setMessages] = useState<DMMessage[]>([]);
  const [other, setOther] = useState<{ id: string; username: string; display_name: string | null; avatar_url: string | null } | null>(null);
  const [loading, setLoading] = useState(true);
  const seenIds = useRef(new Set<string>());

  const load = useCallback(async () => {
    if (!conversationId || !user) return;
    setLoading(true);
    const { data: msgs } = await supabase
      .from("messages")
      .select("*")
      .eq("conversation_id", conversationId)
      .order("created_at", { ascending: true })
      .limit(200);
    setMessages((await signMediaDeep(msgs ?? [])) as any);
    seenIds.current = new Set((msgs ?? []).map((m: any) => m.id));

    const { data: parts } = await supabase
      .from("conversation_participants")
      .select("user_id, profile:profiles!conversation_participants_user_id_fkey(id, username, display_name, avatar_url)")
      .eq("conversation_id", conversationId)
      .neq("user_id", user.id);
    setOther(((parts ?? [])[0] as any)?.profile ?? null);

    // mark read
    await supabase.from("conversation_participants").update({ last_read_at: new Date().toISOString() })
      .eq("conversation_id", conversationId).eq("user_id", user.id);

    setLoading(false);
  }, [conversationId, user]);

  useEffect(() => {
    load();
    if (!conversationId) return;
    const ch = supabase
      .channel(`dm-${conversationId}`)
      .on("postgres_changes",
        { event: "INSERT", schema: "public", table: "messages", filter: `conversation_id=eq.${conversationId}` },
        (payload) => {
          const m = payload.new as DMMessage;
          if (seenIds.current.has(m.id)) return;
          seenIds.current.add(m.id);
          signMediaDeep(m).then((signed) => setMessages((prev) => [...prev, signed]));
          if (user && m.sender_id !== user.id) {
            supabase.from("conversation_participants")
              .update({ last_read_at: new Date().toISOString() })
              .eq("conversation_id", conversationId).eq("user_id", user.id);
          }
        }
      )
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [conversationId, user, load]);

  /** listingRef attaches the item the message is about (see src/lib/itemChat.ts). */
  const sendText = async (body: string, listingRef?: ListingRef | null) => {
    if (!conversationId || !user || !body.trim()) return;
    const { error } = await supabase.from("messages").insert({
      conversation_id: conversationId, sender_id: user.id,
      body: body.trim(), media_type: "text",
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ...(listingRef ? { listing_ref: listingRef as any } : {}),
    });
    if (error) throw new Error(privateMessageError(error));
  };

  const sendMedia = async (file: File, type: "voice" | "image" | "video", durationSec?: number) => {
    if (!conversationId || !user) return;
    const ext = file.name.split(".").pop() || (type === "voice" ? "webm" : type === "image" ? "jpg" : "mp4");
    const path = `${conversationId}/${crypto.randomUUID()}.${ext}`;
    const { error: upErr } = await supabase.storage.from("dm-media").upload(path, file, { contentType: file.type, upsert: false });
    if (upErr) throw upErr;
    const { data: signed } = await supabase.storage.from("dm-media").createSignedUrl(path, 60);
    const { error } = await supabase.from("messages").insert({
      conversation_id: conversationId, sender_id: user.id,
      media_url: signed?.signedUrl ?? null,
      media_type: type,
      duration_seconds: durationSec ?? null,
    });
    if (error) {
      await supabase.storage.from("dm-media").remove([path]);
      throw new Error(privateMessageError(error));
    }
  };

  return { messages, other, loading, sendText, sendMedia };
};
