import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ChevronLeft, Share2, Send, Users, Mic, MicOff, Video, VideoOff, X, UserPlus, Loader2, Heart, Flag, PhoneOff, Lock,
} from "lucide-react";
import LiveBadge from "@/components/live/LiveBadge";
import FloatingHearts from "@/components/live/FloatingHearts";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { HangoutMember, useHangoutCall, useHangoutChat, useHangoutRoom } from "@/hooks/useHangout";
import { MAX_HANGOUT_GUESTS, isInCall } from "@/lib/hangout";
import { toast } from "sonner";

export const StreamVideo = ({ stream, muted }: { stream: MediaStream; muted?: boolean }) => {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (ref.current && ref.current.srcObject !== stream) ref.current.srcObject = stream;
  }, [stream]);
  return <video ref={ref} autoPlay playsInline muted={muted} className="absolute inset-0 w-full h-full object-cover" />;
};

export const Avatar = ({ member, size }: { member?: HangoutMember; size: string }) =>
  member?.avatar_url ? (
    <img src={member.avatar_url} alt="" className={`${size} rounded-full object-cover ring-2 ring-white/30`} />
  ) : (
    <div className={`${size} rounded-full bg-zinc-700 ring-2 ring-white/30 flex items-center justify-center text-white font-bold uppercase`}>
      {(member?.username ?? "?").slice(0, 1)}
    </div>
  );

interface TileProps {
  member?: HangoutMember;
  stream?: MediaStream | null;
  isMe: boolean;
  inCall: boolean;
  muted?: boolean;
  camOff?: boolean;
  connected?: boolean;
  label?: string;
  avatarSize: string;
  /** Play this camera without sound (someone watching who has not turned sound on). */
  silent?: boolean;
  children?: React.ReactNode;
}

export const Tile = ({ member, stream, isMe, inCall, muted, camOff, connected, label, avatarSize, silent, children }: TileProps) => {
  const showVideo = !!stream && !camOff;
  return (
    <div className="relative w-full h-full rounded-2xl overflow-hidden ring-1 ring-white/10 bg-zinc-900" data-testid={`hangout-tile-${member?.username ?? "unknown"}`}>
      {stream && <div className={showVideo ? "" : "hidden"}><StreamVideo stream={stream} muted={isMe || silent} /></div>}
      {!showVideo && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-zinc-900 to-zinc-700">
          <Avatar member={member} size={avatarSize} />
          {!inCall && <span className="text-[10px] text-white/70 flex items-center gap-1"><Lock className="w-3 h-3" /> Join to see and hear</span>}
          {inCall && !isMe && !stream && (
            <span className="text-[10px] text-white/70 flex items-center gap-1"><Loader2 className="w-3 h-3 animate-spin" /> Connecting…</span>
          )}
        </div>
      )}
      <div className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/50 backdrop-blur-sm flex items-center gap-1.5 max-w-[75%]">
        <span className="text-[10px] font-semibold text-white truncate">@{member?.username ?? "member"}{isMe ? " (you)" : ""}</span>
        {label && <span className="text-[9px] uppercase tracking-wide text-primary font-extrabold">{label}</span>}
        {inCall && !isMe && connected && <span className="w-1.5 h-1.5 rounded-full bg-green-400" data-testid="hangout-connected" />}
      </div>
      {muted && (
        <div className="absolute bottom-1.5 left-1.5 p-1 rounded-full bg-black/60">
          <MicOff className="w-3 h-3 text-red-400" />
        </div>
      )}
      {children}
    </div>
  );
};

const HangOutRoom = ({ roomId }: { roomId: string }) => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { room, guests, members, loading, role, live, loadMembers, requestSeat, respond, removeGuest, leave, endRoom } = useHangoutRoom(roomId);
  const inCall = isInCall(role) && live;

  const approved = guests.filter((g) => g.status === "approved");
  const requests = guests.filter((g) => g.status === "requested");
  const participantIds = room ? [room.host_id, ...approved.map((g) => g.user_id)] : [];
  const peerIds = participantIds.filter((id) => id !== user?.id);

  const call = useHangoutCall(roomId, user?.id ?? null, peerIds, inCall);
  const { lines, sendLine } = useHangoutChat(roomId, !!user && !!room, loadMembers);

  const scrollRef = useRef<HTMLDivElement>(null);
  const [chatText, setChatText] = useState("");
  const [heartTrigger, setHeartTrigger] = useState(0);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [lines.length]);

  // Closing the tab frees the seat (or ends the room for the host).
  const exitRef = useRef<() => void>(() => {});
  exitRef.current = () => {
    if (!live) return;
    if (role === "host") endRoom().catch(() => {});
    else if (role === "guest" || role === "waiting") leave().catch(() => {});
  };
  useEffect(() => {
    const onHide = () => exitRef.current();
    window.addEventListener("pagehide", onHide);
    return () => window.removeEventListener("pagehide", onHide);
  }, []);

  const run = async (fn: () => Promise<void>, ok?: string) => {
    setBusy(true);
    try { await fn(); if (ok) toast.success(ok); }
    catch (e: any) { toast.error(friendly(e?.message)); }
    finally { setBusy(false); }
  };

  const goBack = async () => {
    exitRef.current();
    navigate("/live");
  };

  const onShare = async () => {
    const url = `${window.location.origin}/live/${roomId}`;
    try {
      if (navigator.share) await navigator.share({ title: room?.title ?? "Hang Out", url });
      else { await navigator.clipboard.writeText(url); toast.success("Link copied"); }
    } catch { /* share cancelled */ }
  };

  const report = async (memberId: string) => {
    if (!user) return;
    const { error } = await supabase.from("reports").insert({
      reporter_id: user.id, target_type: "user", target_id: memberId,
      reason: "live_hangout", details: `Reported during Hang Out ${roomId}`,
    });
    if (error) toast.error("Couldn't send the report"); else toast.success("Reported — our team will review it");
  };

  const submitChat = async () => {
    const text = chatText.trim();
    if (!text) return;
    if (!user) { toast.error("Sign in to chat"); return; }
    setChatText("");
    try { await sendLine(text); } catch { toast.error("Message not sent"); setChatText(text); }
  };

  if (loading) {
    return (
      <div className="fixed inset-0 bg-black flex items-center justify-center z-50">
        <Loader2 className="w-6 h-6 animate-spin text-primary" />
      </div>
    );
  }

  if (!room || room.kind !== "together" || !live) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center gap-4 p-6">
        <p className="text-muted-foreground" data-testid="hangout-ended">
          {room && room.kind === "together" ? "This Hang Out has ended." : "This live stream isn't available."}
        </p>
        <button onClick={() => navigate("/live")} className="action-button action-button-primary">Back to Live</button>
      </div>
    );
  }

  const isHost = role === "host";
  const streamFor = (id: string) => (id === user?.id ? call.localStream : call.remoteStreams[id]);
  const stateFor = (id: string) =>
    id === user?.id ? { muted: call.muted, camOff: call.camOff } : call.peerStates[id] ?? { muted: false, camOff: false };
  const slots: (string | null)[] = Array.from({ length: MAX_HANGOUT_GUESTS }, (_, i) => approved[i]?.user_id ?? null);
  const host = members[room.host_id];
  const hostState = stateFor(room.host_id);

  return (
    <div className="fixed inset-0 bg-black flex justify-center z-50 h-[100dvh] w-screen overflow-hidden">
      <div className="relative w-full h-full max-w-md mx-auto flex flex-col pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
        <div className="relative z-20 p-3 flex items-center justify-between">
          <button onClick={goBack} className="neo-button-icon p-2 bg-background/40 backdrop-blur-sm" aria-label="Back">
            <ChevronLeft className="w-5 h-5 text-white" />
          </button>
          <div className="flex items-center gap-2">
            <LiveBadge />
            <span className="px-2 py-0.5 rounded-md bg-black/50 backdrop-blur-sm text-white text-[11px] font-semibold flex items-center gap-1" data-testid="hangout-count">
              <Users className="w-3 h-3" /> {participantIds.length}
            </span>
          </div>
          <button onClick={onShare} className="neo-button-icon p-2 bg-background/40 backdrop-blur-sm" aria-label="Share">
            <Share2 className="w-5 h-5 text-white" />
          </button>
        </div>

        {/* Top half: host */}
        <div className="relative h-[42%] mx-3">
          <Tile
            member={host}
            stream={streamFor(room.host_id)}
            isMe={isHost}
            inCall={inCall}
            muted={hostState.muted}
            camOff={hostState.camOff}
            connected={call.connected[room.host_id]}
            label="Host"
            avatarSize="w-20 h-20"
          >
            <FloatingHearts trigger={heartTrigger} />
            <div className="absolute bottom-2 left-2 right-2 pointer-events-none">
              <h1 className="text-xs text-white/95 line-clamp-1 font-semibold drop-shadow text-right">{room.title}</h1>
            </div>
            {!isHost && user && (
              <button onClick={() => report(room.host_id)} className="absolute top-1.5 right-1.5 neo-button-icon p-1 bg-background/40 backdrop-blur-sm" aria-label="Report host">
                <Flag className="w-3 h-3 text-white" />
              </button>
            )}
          </Tile>
        </div>

        {/* Join requests (host only) */}
        {isHost && requests.length > 0 && (
          <div className="mx-3 mt-2 neo-card rounded-xl px-2 py-1.5 flex items-center gap-2 overflow-x-auto" data-testid="hangout-requests">
            <span className="text-[10px] uppercase tracking-wide font-semibold text-muted-foreground shrink-0">Requests</span>
            {requests.map((r) => (
              <div key={r.user_id} className="flex items-center gap-1 shrink-0">
                <Avatar member={members[r.user_id]} size="w-5 h-5" />
                <span className="text-[10px] font-semibold truncate max-w-[70px]">@{members[r.user_id]?.username ?? "member"}</span>
                <button
                  disabled={busy}
                  onClick={() => run(() => respond(r.user_id, true))}
                  className="action-button action-button-primary px-2 py-0.5 text-[10px]"
                  aria-label={`Accept ${members[r.user_id]?.username ?? "member"}`}
                >
                  Accept
                </button>
                <button
                  disabled={busy}
                  onClick={() => run(() => respond(r.user_id, false))}
                  className="neo-button-icon p-1"
                  aria-label={`Decline ${members[r.user_id]?.username ?? "member"}`}
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Bottom half: up to four guests */}
        <div className="relative flex-1 min-h-0 mt-2 mx-3 grid grid-cols-2 grid-rows-2 gap-2">
          {slots.map((id, i) =>
            id ? (
              <Tile
                key={id}
                member={members[id]}
                stream={streamFor(id)}
                isMe={id === user?.id}
                inCall={inCall}
                muted={stateFor(id).muted}
                camOff={stateFor(id).camOff}
                connected={call.connected[id]}
                avatarSize="w-12 h-12"
              >
                <div className="absolute top-1.5 right-1.5 flex items-center gap-1">
                  {user && id !== user.id && (
                    <button onClick={() => report(id)} className="neo-button-icon p-1 bg-background/40 backdrop-blur-sm" aria-label={`Report ${members[id]?.username ?? "member"}`}>
                      <Flag className="w-3 h-3 text-white" />
                    </button>
                  )}
                  {isHost && (
                    <button
                      onClick={() => run(() => removeGuest(id), "Removed from the room")}
                      className="neo-button-icon p-1 bg-background/40 backdrop-blur-sm"
                      aria-label={`Remove ${members[id]?.username ?? "member"}`}
                    >
                      <X className="w-3 h-3 text-white" />
                    </button>
                  )}
                </div>
              </Tile>
            ) : (
              <div key={`empty-${i}`} className="relative rounded-2xl overflow-hidden ring-1 ring-white/10 bg-black/60 flex flex-col items-center justify-center gap-2 text-white/60">
                <UserPlus className="w-5 h-5" />
                <span className="text-[10px] uppercase tracking-wide font-semibold">Open seat</span>
              </div>
            ),
          )}
        </div>

        {/* Chat */}
        <div ref={scrollRef} className="relative z-10 mx-3 mt-2 max-h-16 overflow-y-auto space-y-1">
          {lines.slice(-6).map((l) => (
            <p
              key={l.id}
              className={`text-[11px] leading-tight ${l.kind === "chat" ? "text-white/90" : "text-white/60 italic"}`}
              data-testid={`hangout-chat-${l.kind}`}
            >
              <span className="font-semibold mr-1">@{members[l.user_id]?.username ?? "member"}</span>
              {l.kind === "chat" ? l.body : l.kind === "join" ? "joined the room" : "left the room"}
            </p>
          ))}
        </div>

        {call.mediaError && inCall && (
          <p className="mx-3 mt-1 text-[11px] text-red-400" data-testid="hangout-media-error">{call.mediaError}</p>
        )}

        {/* Seat actions */}
        <div className="relative z-20 px-3 pt-2">
          {inCall ? (
            <div className="flex items-center justify-center gap-3">
              <button onClick={call.toggleMute} className="neo-button-icon p-2.5 rounded-full" aria-label={call.muted ? "Unmute microphone" : "Mute microphone"}>
                {call.muted ? <MicOff className="w-4 h-4 text-red-400" /> : <Mic className="w-4 h-4 text-white" />}
              </button>
              <button onClick={call.toggleCamera} className="neo-button-icon p-2.5 rounded-full" aria-label={call.camOff ? "Turn camera on" : "Turn camera off"}>
                {call.camOff ? <VideoOff className="w-4 h-4 text-red-400" /> : <Video className="w-4 h-4 text-white" />}
              </button>
              <button
                disabled={busy}
                onClick={() => run(async () => { await (isHost ? endRoom() : leave()); navigate("/live"); })}
                className="action-button px-4 py-2 text-xs flex items-center gap-1.5 text-red-400"
              >
                <PhoneOff className="w-4 h-4" /> {isHost ? "End Hang Out" : "Leave"}
              </button>
            </div>
          ) : !user ? (
            <button onClick={() => navigate("/auth")} className="action-button action-button-primary w-full py-2 text-sm">Sign in to join</button>
          ) : role === "waiting" ? (
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-white/80 flex items-center gap-2" data-testid="hangout-waiting">
                <Loader2 className="w-4 h-4 animate-spin text-primary" /> Waiting for the host to let you in…
              </span>
              <button disabled={busy} onClick={() => run(leave)} className="action-button px-3 py-1.5 text-xs">Cancel</button>
            </div>
          ) : role === "removed" ? (
            <p className="text-xs text-white/70 text-center py-2">The host removed you from this room.</p>
          ) : approved.length >= MAX_HANGOUT_GUESTS ? (
            <p className="text-xs text-white/70 text-center py-2">This room is full right now.</p>
          ) : (
            <button
              disabled={busy}
              onClick={() => run(requestSeat)}
              className="action-button action-button-primary w-full py-2 text-sm"
            >
              {room.auto_join ? "Join now" : role === "declined" ? "Ask to join again" : "Ask to join"}
            </button>
          )}
        </div>

        {/* Chat input */}
        <div className="relative z-20 px-3 pb-3 pt-2 flex items-center gap-2">
          <input
            value={chatText}
            onChange={(e) => setChatText(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") submitChat(); }}
            placeholder="Say something…"
            maxLength={300}
            className="flex-1 neo-card-inset rounded-full px-4 py-2 bg-transparent outline-none text-sm text-white placeholder:text-white/50"
          />
          <button onClick={submitChat} className="neo-button-icon p-2.5 rounded-full" aria-label="Send message">
            <Send className="w-4 h-4 text-primary" />
          </button>
          <button onClick={() => setHeartTrigger((n) => n + 1)} className="neo-button-icon p-2.5 rounded-full" aria-label="Send a heart">
            <Heart className="w-4 h-4 text-red-400 fill-red-400" />
          </button>
        </div>
      </div>
    </div>
  );
};

const friendly = (message?: string) => {
  if (!message) return "Something went wrong. Please try again.";
  if (message.includes("room is full")) return "This room is full right now.";
  if (message.includes("removed you")) return "The host removed you from this room.";
  if (message.includes("cannot join")) return "You can't join this room.";
  if (message.includes("not live")) return "This Hang Out has ended.";
  return "Something went wrong. Please try again.";
};

export default HangOutRoom;
