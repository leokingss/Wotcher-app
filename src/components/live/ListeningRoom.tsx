import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronLeft, Headphones, Loader2, Pause, Play, Send, Share2, Users, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useHangoutChat, useHangoutRoom } from "@/hooks/useHangout";
import { useListeningReactions } from "@/hooks/useListeningReactions";
import { useMusicLibrary } from "@/hooks/useMusicLibrary";
import { PlayerTrack, usePlayer } from "@/hooks/usePlayer";
import { isInCall } from "@/lib/hangout";
import { LISTENING_REACTIONS, listeningPosition } from "@/lib/listening";
import { formatClock } from "@/lib/playerQueue";
import { signMediaDeep } from "@/lib/mediaUrl";
import LiveBadge from "@/components/live/LiveBadge";

const DEFAULT_COVER = "https://images.unsplash.com/photo-1493225457124-a3eb161ffa5f?w=900&h=900&fit=crop";

/** A saved listening party: the host controls one real song for every approved listener. */
const ListeningRoom = ({ roomId }: { roomId: string }) => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { room, guests, members, loading, role, live, refresh, requestSeat, respond, leave, endRoom } = useHangoutRoom(roomId);
  const isHost = role === "host";
  const joined = isInCall(role) && live;
  const { lines, sendLine } = useHangoutChat(roomId, !!user && !!room, refresh);
  const { reactions, react } = useListeningReactions(roomId, joined);
  const { syncPlayback, stop, getAudio, track: currentTrack, hasAudio, isPlaying } = usePlayer();
  const [busy, setBusy] = useState(false);
  const [chatText, setChatText] = useState("");
  const [now, setNow] = useState(Date.now());
  const [audioDuration, setAudioDuration] = useState(0);
  const scrollRef = useRef<HTMLDivElement>(null);
  const ownLibrary = useMusicLibrary(user?.id, "all", "", isHost && live);

  const trackQuery = useQuery({
    queryKey: ["listening-track", room?.sync_track_id],
    enabled: !!room?.sync_track_id,
    queryFn: async () => {
      const id = room!.sync_track_id!;
      const { data, error } = await supabase
        .from("tracks")
        .select("id,title,artist_id,audio_url,cover_url,duration_seconds")
        .eq("id", id)
        .maybeSingle();
      if (error) throw error;
      if (!data) return null;
      const { data: artist } = await supabase.from("profile_directory").select("username,display_name").eq("id", data.artist_id).maybeSingle();
      const signed = await signMediaDeep(data);
      return {
        id: signed.id,
        title: signed.title,
        artist: artist?.display_name || artist?.username || "Artist",
        cover: signed.cover_url || DEFAULT_COVER,
        audioUrl: signed.audio_url,
        duration: signed.duration_seconds ?? 0,
      };
    },
  });

  const playerTrack = useMemo<PlayerTrack | null>(() => trackQuery.data ?? null, [trackQuery.data]);
  const approved = guests.filter((g) => g.status === "approved");
  const requests = guests.filter((g) => g.status === "requested");
  const position = room ? listeningPosition(room, now) : 0;
  const duration = audioDuration || trackQuery.data?.duration || 0;

  useEffect(() => {
    const audio = getAudio();
    const update = () => setAudioDuration(Number.isFinite(audio.duration) ? audio.duration : 0);
    update();
    audio.addEventListener("durationchange", update);
    audio.addEventListener("loadedmetadata", update);
    return () => {
      audio.removeEventListener("durationchange", update);
      audio.removeEventListener("loadedmetadata", update);
    };
  }, [getAudio, playerTrack?.id]);

  useEffect(() => {
    if (!joined || !room?.sync_playing) return;
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [joined, room?.sync_playing, room?.sync_revision]);

  useEffect(() => {
    if (!joined || !room?.sync_track_id || !playerTrack) return;
    syncPlayback(playerTrack, listeningPosition(room), room.sync_playing);
  }, [joined, room?.sync_revision, room?.sync_track_id, playerTrack, syncPlayback]);

  // Correct drift and undo a listener's local Mini Player controls while the host is live.
  useEffect(() => {
    if (!joined || !room?.sync_playing || !playerTrack) return;
    const timer = window.setInterval(() => syncPlayback(playerTrack, listeningPosition(room), true), 2000);
    return () => window.clearInterval(timer);
  }, [joined, room?.sync_revision, room?.sync_playing, playerTrack, syncPlayback]);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [lines.length]);

  useEffect(() => {
    if (!live) stop();
  }, [live, stop]);

  const run = async (action: () => Promise<unknown>, message?: string) => {
    setBusy(true);
    try {
      await action();
      await refresh();
      if (message) toast.success(message);
    } catch (error: any) {
      toast.error(error?.message ?? "That didn't work. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const setPlayback = async (trackId: string, playing: boolean, at: number) => {
    const { error } = await supabase.rpc("set_listening_playback", {
      _room: roomId, _track_id: trackId, _playing: playing, _position: Math.max(0, at),
    });
    if (error) throw error;
    await refresh();
  };

  const togglePlayback = () => run(async () => {
    if (!room?.sync_track_id) throw new Error("Choose a song first");
    const at = currentTrack?.id === room.sync_track_id && hasAudio
      ? getAudio().currentTime || 0
      : listeningPosition(room);
    await setPlayback(room.sync_track_id, !room.sync_playing, at);
  });

  const submitChat = async () => {
    const text = chatText.trim();
    if (!text || !joined) return;
    setChatText("");
    try { await sendLine(text); } catch { setChatText(text); toast.error("Message not sent"); }
  };

  const share = async () => {
    const url = `${window.location.origin}/live/${roomId}`;
    try {
      if (navigator.share) await navigator.share({ title: room?.title ?? "Listening Party", url });
      else { await navigator.clipboard.writeText(url); toast.success("Invite link copied"); }
    } catch { /* sharing dismissed */ }
  };

  if (loading) return <div className="fixed inset-0 bg-black z-50 flex items-center justify-center"><Loader2 className="w-6 h-6 animate-spin text-primary" /></div>;
  if (!room || room.kind !== "sync" || !live) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center gap-4 p-6">
        <p className="text-muted-foreground">This listening party has ended.</p>
        <button onClick={() => navigate("/live")} className="action-button action-button-primary">Back to Live</button>
      </div>
    );
  }

  const listenerIds = [room.host_id, ...approved.map((g) => g.user_id)];
  const progress = duration > 0 ? Math.min(100, (position / duration) * 100) : 0;

  return (
    <div className="fixed inset-0 z-50 h-[100dvh] overflow-y-auto bg-background">
      <div className="max-w-lg mx-auto min-h-full px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] space-y-4">
        <header className="flex items-center justify-between">
          <button onClick={() => navigate("/live")} className="neo-button-icon p-2" aria-label="Back"><ChevronLeft className="w-5 h-5" /></button>
          <LiveBadge />
          <button onClick={share} className="neo-button-icon p-2" aria-label="Invite to listening party"><Share2 className="w-5 h-5" /></button>
        </header>

        <div className="text-center">
          <h1 className="text-xl font-bold tracking-tight">{room.title}</h1>
          <p className="text-xs text-muted-foreground mt-1">Hosted by @{members[room.host_id]?.username ?? "member"} · {listenerIds.length} listening</p>
        </div>

        <section className="relative neo-card rounded-3xl p-5 overflow-hidden" data-testid="listening-stage">
          <div className="flex items-center gap-4">
            <motion.img
              src={playerTrack?.cover || DEFAULT_COVER}
              alt={playerTrack?.title ?? "Listening party"}
              className="w-24 h-24 rounded-full object-cover ring-4 ring-background shadow-xl"
              animate={{ rotate: room.sync_playing ? 360 : 0 }}
              transition={{ duration: 16, repeat: room.sync_playing ? Infinity : 0, ease: "linear" }}
            />
            <div className="min-w-0 flex-1">
              <p className="font-bold truncate">{playerTrack?.title ?? "Choose the first song"}</p>
              <p className="text-sm text-muted-foreground truncate">{playerTrack?.artist ?? "The host is setting the mood"}</p>
              <div className="flex items-center gap-2 mt-3">
                <span className="text-[10px] tabular-nums text-muted-foreground">{formatClock(position)}</span>
                <div className="flex-1 h-1.5 rounded-full bg-muted overflow-hidden"><div className="h-full bg-primary" style={{ width: `${progress}%` }} /></div>
                <span className="text-[10px] tabular-nums text-muted-foreground">{formatClock(duration)}</span>
              </div>
            </div>
          </div>

          <div className="relative h-24 mt-3 overflow-hidden" aria-live="polite">
            <AnimatePresence>
              {reactions.map((reaction, index) => (
                <motion.div
                  key={reaction.id}
                  initial={{ y: 70, opacity: 0, scale: 0.7 }}
                  animate={{ y: -10, opacity: 1, scale: 1 }}
                  exit={{ opacity: 0 }}
                  className="absolute bottom-0 text-2xl"
                  style={{ left: `${12 + ((index * 23) % 72)}%` }}
                >
                  {reaction.emoji}
                </motion.div>
              ))}
            </AnimatePresence>
            {!reactions.length && <div className="h-full flex items-center justify-center text-xs text-muted-foreground"><Headphones className="w-4 h-4 mr-2" /> Same song, same moment.</div>}
          </div>

          <div className="flex -space-x-2 justify-center">
            {listenerIds.map((id) => {
              const member = members[id];
              return member?.avatar_url ? (
                <img key={id} src={member.avatar_url} alt={member.username} className="w-9 h-9 rounded-full object-cover ring-2 ring-background" />
              ) : (
                <div key={id} className="w-9 h-9 rounded-full neo-button-icon ring-2 ring-background flex items-center justify-center text-xs font-bold uppercase">{member?.username?.[0] ?? "?"}</div>
              );
            })}
          </div>
        </section>

        {isHost && (
          <section className="neo-card-inset rounded-2xl p-3 space-y-3">
            <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground" htmlFor="listening-song">Song for everyone</label>
            <select
              id="listening-song"
              value={room.sync_track_id ?? ""}
              onChange={(e) => e.target.value && run(() => setPlayback(e.target.value, false, 0))}
              className="w-full neo-card rounded-xl px-3 py-2.5 bg-background text-sm"
            >
              <option value="">Choose one of your uploaded songs</option>
              {ownLibrary.songs.map((song) => <option key={song.id} value={song.id}>{song.title}</option>)}
            </select>
            {!ownLibrary.songs.length && <p className="text-[11px] text-muted-foreground">Upload a song on your artist profile first, then choose it here.</p>}
            <button disabled={busy || !room.sync_track_id} onClick={togglePlayback} className="action-button action-button-primary w-full py-2.5 text-sm flex items-center justify-center gap-2 disabled:opacity-40">
              {room.sync_playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              {room.sync_playing ? "Pause for everyone" : "Play together"}
            </button>
          </section>
        )}

        {!isHost && joined && room.sync_playing && !isPlaying && (
          <button onClick={() => playerTrack && syncPlayback(playerTrack, listeningPosition(room), true)} className="action-button action-button-primary w-full py-2.5 text-sm">
            Tap to hear in sync
          </button>
        )}

        {isHost && requests.length > 0 && (
          <section className="neo-card rounded-2xl p-3 space-y-2" data-testid="listening-requests">
            <p className="text-xs uppercase tracking-wide font-semibold text-muted-foreground">Waiting to join</p>
            {requests.map((request) => (
              <div key={request.user_id} className="flex items-center gap-2">
                <span className="text-sm flex-1 truncate">@{members[request.user_id]?.username ?? "member"}</span>
                <button disabled={busy} onClick={() => run(() => respond(request.user_id, true))} className="action-button action-button-primary px-3 py-1 text-xs" aria-label={`Accept ${members[request.user_id]?.username ?? "member"}`}>Accept</button>
                <button disabled={busy} onClick={() => run(() => respond(request.user_id, false))} className="neo-button-icon p-1.5" aria-label={`Decline ${members[request.user_id]?.username ?? "member"}`}><X className="w-4 h-4" /></button>
              </div>
            ))}
          </section>
        )}

        {!joined && (
          <div>
            {!user ? (
              <button onClick={() => navigate("/auth")} className="action-button action-button-primary w-full py-2.5 text-sm">Sign in to join</button>
            ) : role === "waiting" ? (
              <div className="flex items-center gap-2"><span className="text-xs flex-1 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin text-primary" /> Waiting for the host…</span><button onClick={() => run(leave)} className="action-button px-3 py-1.5 text-xs">Cancel</button></div>
            ) : role === "removed" ? (
              <p className="text-center text-xs text-muted-foreground">The host removed you from this listening party.</p>
            ) : (
              <button disabled={busy} onClick={() => run(requestSeat)} className="action-button action-button-primary w-full py-2.5 text-sm">{room.auto_join ? "Join and listen" : role === "declined" ? "Ask to join again" : "Ask to join"}</button>
            )}
          </div>
        )}

        <div className="flex items-center justify-center gap-2">
          {LISTENING_REACTIONS.map((emoji) => (
            <button key={emoji} disabled={!joined} onClick={() => react(emoji).catch((e) => toast.error(e.message))} className="neo-button-icon w-11 h-11 rounded-full flex items-center justify-center text-xl disabled:opacity-40" aria-label={`React ${emoji}`}>{emoji}</button>
          ))}
        </div>

        <section className="space-y-2">
          <div ref={scrollRef} className="max-h-32 overflow-y-auto space-y-1.5">
            {lines.slice(-20).map((line) => (
              <p key={line.id} className={`text-xs ${line.kind === "chat" ? "" : "text-muted-foreground italic"}`}>
                <span className="font-semibold mr-1">@{members[line.user_id]?.username ?? "member"}</span>
                {line.kind === "chat" ? line.body : line.kind === "join" ? "joined the listening party" : "left the listening party"}
              </p>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <input value={chatText} onChange={(e) => setChatText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && submitChat()} disabled={!joined} placeholder={joined ? "Say something…" : "Join to chat"} maxLength={300} className="flex-1 neo-card-inset rounded-full px-4 py-2.5 bg-transparent outline-none text-sm" />
            <button onClick={submitChat} disabled={!joined} className="neo-button-icon p-2.5 rounded-full" aria-label="Send message"><Send className="w-4 h-4 text-primary" /></button>
          </div>
        </section>

        {joined && (
          <button disabled={busy} onClick={() => run(async () => { await (isHost ? endRoom() : leave()); stop(); navigate("/live"); })} className="block mx-auto text-xs text-destructive">
            {isHost ? "End listening party" : "Leave listening party"}
          </button>
        )}
      </div>
    </div>
  );
};

export default ListeningRoom;
