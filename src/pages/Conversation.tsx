import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { LISTING_COLUMNS } from "@/hooks/useListings";
import { buildListingRef, itemBelongsInChat, parseListingRef } from "@/lib/itemChat";
import ListingDialog from "@/components/ListingDialog";
import { ArrowLeft, Send, Mic, Square, Trash2, Play, Pause, Paperclip, Image as ImageIcon, Film, Phone, Video as VideoIcon, Flag, Tag, X } from "lucide-react";
import { useConversation } from "@/hooks/useConversation";
import { useAuth } from "@/hooks/useAuth";
import { formatRelative } from "@/lib/time";
import { toast } from "sonner";
import CallOverlay from "@/components/CallOverlay";
import ReportDialog from "@/components/ReportDialog";

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

const Conversation = () => {
  const { conversationId } = useParams<{ conversationId: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { messages, other, loading, sendText, sendMedia } = useConversation(conversationId);

  const [text, setText] = useState("");
  const [params, setParams] = useSearchParams();
  const itemId = params.get("item");
  const [openItem, setOpenItem] = useState<string | null>(null);
  const clearItem = () => setParams((prev) => { const n = new URLSearchParams(prev); n.delete("item"); return n; }, { replace: true });

  // The item a buyer came here to ask about; it travels with their next message.
  const { data: pendingItem } = useQuery({
    queryKey: ["chat-item", itemId, user?.id, other?.id],
    enabled: !!itemId && !!user && !!other,
    queryFn: async () => {
      const { data, error } = await supabase.from("listings").select(LISTING_COLUMNS).eq("id", itemId!).maybeSingle();
      if (error) throw error;
      if (!data || !itemBelongsInChat(data.seller_id, user!.id, other!.id)) return null;
      return buildListingRef(data);
    },
  });
  const [call, setCall] = useState<null | "audio" | "video">(null);
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const otherName = other?.display_name || other?.username || "They";

  // Spoken by a screen reader when a message arrives or is sent; the first load stays silent.
  const [announcement, setAnnouncement] = useState("");
  const lastSeenId = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (loading) return;
    const last = messages[messages.length - 1];
    const lastId = last?.id ?? null;
    if (lastSeenId.current !== undefined && lastId && lastId !== lastSeenId.current) {
      const what = last.media_type === "text" ? last.body ?? "" : last.media_type === "voice" ? "voice note" : last.media_type === "image" ? "photo" : "video";
      setAnnouncement(last.sender_id === user?.id ? `Sent: ${what}` : `${otherName}: ${what}`);
    }
    lastSeenId.current = lastId;
  }, [messages, loading]);

  useEffect(() => {
    scrollerRef.current?.scrollTo({ top: scrollerRef.current.scrollHeight, behavior: "smooth" });
  }, [messages]);

  const handleSend = async () => {
    if (!text.trim()) return;
    const v = text;
    setText("");
    // The Send button is replaced once the box is empty, so keep focus in the box.
    inputRef.current?.focus();
    try {
      await sendText(v, pendingItem ?? null);
      if (itemId) clearItem();
    } catch (e: any) { toast.error(e.message ?? "Send failed"); setText(v); }
  };

  const startRec = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      chunksRef.current = [];
      mr.ondataavailable = (e) => e.data.size && chunksRef.current.push(e.data);
      mr.onstop = async () => {
        const blob = new Blob(chunksRef.current, { type: "audio/webm" });
        stream.getTracks().forEach((t) => t.stop());
        const dur = elapsed;
        try {
          await sendMedia(new File([blob], "voice.webm", { type: "audio/webm" }), "voice", dur);
        } catch (e: any) { toast.error(e.message ?? "Voice upload failed"); }
        setElapsed(0);
      };
      mr.start();
      recorderRef.current = mr;
      setElapsed(0); setRecording(true);
      timerRef.current = window.setInterval(() => setElapsed((e) => e + 1), 1000);
    } catch { toast.error("Microphone access denied"); }
  };
  const stopRec = () => {
    recorderRef.current?.stop();
    setRecording(false);
    if (timerRef.current) window.clearInterval(timerRef.current);
  };
  const cancelRec = () => {
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.onstop = null as any;
      recorderRef.current.stop();
      recorderRef.current.stream.getTracks().forEach((t) => t.stop());
    }
    setRecording(false); setElapsed(0);
    if (timerRef.current) window.clearInterval(timerRef.current);
  };

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    const type = f.type.startsWith("image/") ? "image" : f.type.startsWith("video/") ? "video" : null;
    if (!type) { toast.error("Only images and videos supported"); return; }
    if (f.size > 25 * 1024 * 1024) { toast.error("File too large (25MB max)"); return; }
    try { await sendMedia(f, type as any); } catch (error: any) { toast.error(error.message ?? "Upload failed"); }
  };

  return (
    <div className="min-h-screen bg-background flex flex-col pb-[calc(4.25rem+env(safe-area-inset-bottom))]">
      <header className="sticky top-0 z-50 bg-background/90 backdrop-blur-md">
        <div className="max-w-lg mx-auto px-4 h-14 flex items-center gap-3">
          <button onClick={() => navigate("/messages")} className="neo-button-icon p-2" aria-label="Back to messages"><ArrowLeft className="w-5 h-5" /></button>
          {other && (
            <button onClick={() => navigate(`/profile/${other.username}`)} aria-label={`${other.display_name || other.username}, @${other.username}. Open profile`} className="flex items-center gap-2 flex-1 min-w-0">
              <div className="neo-button-icon p-0.5">
                <img src={other.avatar_url || `https://api.dicebear.com/7.x/initials/svg?seed=${other.username}`} alt="" className="w-9 h-9 rounded-full object-cover" />
              </div>
              <div className="text-left min-w-0">
                <h1 className="font-semibold text-sm truncate">{other.display_name || other.username}</h1>
                <p className="text-xs text-muted-foreground truncate">@{other.username}</p>
              </div>
            </button>
          )}
          <div className="ml-auto flex items-center gap-1.5">
            <button
              onClick={() => other && setCall("audio")}
              disabled={!other}
              className="neo-button-icon p-2 rounded-full"
              aria-label="Voice call"
            >
              <Phone className="w-4 h-4 text-primary" />
            </button>
            <button
              onClick={() => other && setCall("video")}
              disabled={!other}
              className="neo-button-icon p-2 rounded-full"
              aria-label="Video call"
            >
              <VideoIcon className="w-4 h-4 text-primary" />
            </button>
          </div>
        </div>
      </header>

      <CallOverlay open={!!call} mode={call ?? "audio"} other={other} onClose={() => setCall(null)} />

      <p className="sr-only" aria-live="polite" data-testid="chat-announcement">{announcement}</p>
      <div ref={scrollerRef} role="group" aria-label={`Messages with ${otherName}`} className="flex-1 max-w-lg w-full mx-auto px-4 py-4 overflow-y-auto space-y-2">
        {loading ? (
          <div className="text-center text-muted-foreground text-sm py-12" role="status">Loading…</div>
        ) : messages.length === 0 ? (
          <div className="text-center text-muted-foreground text-sm py-12">Say hi 👋</div>
        ) : messages.map((m) => {
          const mine = m.sender_id === user?.id;
          return (
            <div key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
              <div className={`relative group max-w-[78%] rounded-2xl px-3 py-2 ${mine ? "bg-primary text-primary-foreground rounded-br-md" : "neo-card rounded-bl-md"}`}>
                <span className="sr-only">{mine ? "You said:" : `${otherName} said:`}</span>
                {(() => {
                  const item = parseListingRef(m.listing_ref);
                  return item && (
                    <button type="button" onClick={() => setOpenItem(item.listing_id)} data-testid="message-item"
                      className={`mb-2 w-full flex items-center gap-2 rounded-xl p-2 border text-left ${mine ? "border-primary-foreground/25 bg-black/20" : "border-border/50 bg-muted/40"}`}>
                      <Tag className="w-4 h-4 shrink-0" />
                      <span className="min-w-0">
                        <span className={`block text-[10px] uppercase tracking-wider font-semibold ${mine ? "opacity-70" : "text-muted-foreground"}`}>About this item</span>
                        <span className="block text-xs truncate max-w-[200px]">{item.title}</span>
                        {item.price_label && <span className={`block text-[11px] ${mine ? "opacity-80" : "text-muted-foreground"}`}>{item.price_label}</span>}
                      </span>
                    </button>
                  );
                })()}
                {(m as any).story_ref && (
                  <div className={`mb-2 flex items-center gap-2 rounded-xl p-1.5 border ${mine ? "border-primary-foreground/25 bg-black/20" : "border-border/50 bg-muted/40"}`}>
                    <div className="w-10 h-14 rounded-md overflow-hidden bg-black/40 flex-shrink-0">
                      {(m as any).story_ref.media_url && (
                        /\.(mp4|webm|mov|m4v)(\?|$)/i.test((m as any).story_ref.media_url) ? (
                          <video src={(m as any).story_ref.media_url} className="w-full h-full object-cover" muted />
                        ) : (
                          <img src={(m as any).story_ref.media_url} alt="Story" className="w-full h-full object-cover" />
                        )
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className={`text-[10px] uppercase tracking-wider font-semibold ${mine ? "opacity-70" : "text-muted-foreground"}`}>Replied to story</p>
                      {(m as any).story_ref.caption && (
                        <p className={`text-xs truncate max-w-[180px] ${mine ? "opacity-90" : "text-foreground"}`}>{(m as any).story_ref.caption}</p>
                      )}
                    </div>
                  </div>
                )}
                {m.media_type === "text" && <p className="text-sm whitespace-pre-wrap break-words">{m.body}</p>}
                {m.media_type === "voice" && m.media_url && (
                  <div className="flex items-center gap-2 min-w-[160px]">
                    <audio controls src={m.media_url} className="h-8" aria-label="Voice note" />
                    {m.duration_seconds ? <span className="text-xs opacity-70">{fmt(m.duration_seconds)}</span> : null}
                  </div>
                )}
                {m.media_type === "image" && m.media_url && (
                  <img src={m.media_url} alt="Photo" className="rounded-xl max-w-full max-h-72 object-cover" />
                )}
                {m.media_type === "video" && m.media_url && (
                  <video src={m.media_url} controls aria-label="Video" className="rounded-xl max-w-full max-h-72" />
                )}
                <p className={`text-[10px] mt-1 ${mine ? "opacity-70" : "text-muted-foreground"}`}>{formatRelative(m.created_at)}</p>
                {!mine && (
                  <div className="absolute -right-6 top-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                    <ReportDialog
                      targetType="message"
                      targetId={m.id}
                      trigger={
                        <button className="neo-button-icon w-5 h-5 flex items-center justify-center rounded-full" aria-label="Report message">
                          <Flag className="w-3 h-3 text-muted-foreground" />
                        </button>
                      }
                    />
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="sticky bottom-[calc(4.25rem+env(safe-area-inset-bottom))] bg-background/95 backdrop-blur-md border-t border-border/30">
        <div className="max-w-lg mx-auto px-3 py-3">
          {recording ? (
            <div className="flex items-center gap-2 neo-card-inset p-2 rounded-xl">
              <span aria-hidden="true" className="w-2 h-2 rounded-full bg-destructive animate-pulse" />
              <span className="sr-only" role="status">Recording a voice note</span>
              <span aria-hidden="true" className="flex-1 text-sm text-muted-foreground">Recording · {fmt(elapsed)}</span>
              <button onClick={cancelRec} className="neo-button-icon p-2" aria-label="Delete recording"><Trash2 className="w-4 h-4 text-muted-foreground" /></button>
              <button onClick={stopRec} className="neo-button-icon p-2" aria-label="Send voice note"><Send className="w-4 h-4 text-primary" /></button>
            </div>
          ) : (
            <>
            {pendingItem && (
              <div className="flex items-center gap-2 text-xs px-2 pb-2" data-testid="chat-pending-item">
                <Tag className="w-3.5 h-3.5 text-primary shrink-0" />
                <span className="flex-1 min-w-0 truncate">
                  Asking about <span className="font-semibold">{pendingItem.title}</span>
                  {pendingItem.price_label && <span className="text-muted-foreground"> · {pendingItem.price_label}</span>}
                </span>
                <button onClick={clearItem} aria-label="Remove item from message" className="text-muted-foreground"><X className="w-3.5 h-3.5" /></button>
              </div>
            )}
            <div className="flex items-center gap-2 neo-card-inset p-2 rounded-xl">
              <button onClick={() => fileRef.current?.click()} className="neo-button-icon p-2" aria-label="Attach a photo or video">
                <Paperclip className="w-4 h-4 text-primary" />
              </button>
              <input ref={fileRef} type="file" accept="image/*,video/*" hidden onChange={handleFile} />
              <input
                ref={inputRef}
                aria-label={pendingItem ? `Message ${otherName} about ${pendingItem.title}` : `Message ${otherName}`}
                enterKeyHint="send"
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && (e.preventDefault(), handleSend())}
                placeholder={pendingItem ? "Ask about this item…" : "Message…"}
                className="flex-1 bg-transparent text-sm outline-none px-1"
              />
              {text.trim() ? (
                <button onClick={handleSend} className="neo-button-icon p-2" aria-label="Send"><Send className="w-4 h-4 text-primary" /></button>
              ) : (
                <button onClick={startRec} className="neo-button-icon p-2" aria-label="Record a voice note"><Mic className="w-4 h-4 text-primary" /></button>
              )}
            </div>
            </>
          )}
        </div>
      </div>
      <ListingDialog open={!!openItem} onOpenChange={(o) => !o && setOpenItem(null)} listingId={openItem} />
    </div>
  );
};

export default Conversation;