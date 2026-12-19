import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  ChevronLeft, Share2, Send, Users, Eye, Mic, MicOff, Video, VideoOff, X, UserPlus, Loader2, Heart, Flag, PhoneOff,
  Volume2, VolumeX, Search, Maximize2, Minimize2, DoorOpen, ChevronDown, ChevronUp,
} from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import LiveBadge from "@/components/live/LiveBadge";
import FloatingHearts from "@/components/live/FloatingHearts";
import { Avatar, Tile } from "@/components/live/HangOutRoom";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { HangoutMember, useHangoutCall, useHangoutChat, useHangoutRoom } from "@/hooks/useHangout";
import { isInCall } from "@/lib/hangout";
import {
  LIVE_TOGETHER_KIND, LIVE_TOGETHER_NAME, MAX_LIVE_TOGETHER_GUESTS, cameraBitrates, cameraOrder, chatBadge, gridShape, inviteState,
  liveTogetherError, openSeats, pendingInvites, waitingRoom, watchingCount,
} from "@/lib/liveTogether";
import { toast } from "sonner";
import { useFriends } from "@/hooks/useFriends";
import RoomPlaylist from "@/components/live/RoomPlaylist";
import { LiveEventChips, LiveEventLobby } from "@/components/live/LiveEventPanel";

type WatchState = "idle" | "watching" | "refused";

const LiveTogetherRoom = ({ roomId }: { roomId: string }) => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [audience, setAudience] = useState(0);
  const {
    room, guests, members, loading, role, live, loadMembers, refresh, removeGuest, leave, endRoom, invite, cancelInvite, respondInvite,
    requestBroadcastSeat, respondBroadcastRequest,
  } = useHangoutRoom(roomId, audience);
  const onCamera = isInCall(role) && live;
  const isHost = role === "host";
  const isBroadcast = room?.kind === LIVE_TOGETHER_KIND;
  // Once it ends, the room can no longer be read by people who were watching.
  const sawBroadcast = useRef(false);
  if (isBroadcast) sawBroadcast.current = true;

  const cameras = room ? cameraOrder(room.host_id, guests) : [];
  const invited = pendingInvites(guests);
  // Only the host can read who is waiting; everyone else sees just their own request.
  const waiting = isHost ? waitingRoom(guests) : [];
  const amWaiting = role === "waiting";
  const bitrates = cameraBitrates(cameras.length);
  const peerIds = cameras.filter((id) => id !== user?.id);

  // Anyone not on camera joins the audience; the backend keeps the list and its limit.
  const [watch, setWatch] = useState<WatchState>("idle");
  const [watchNote, setWatchNote] = useState<string | null>(null);
  const [watchTry, setWatchTry] = useState(0);
  const canWatch = !!user && live && isBroadcast && !onCamera && role !== "removed";
  useEffect(() => {
    if (!canWatch) { setWatch("idle"); setWatchNote(null); return; }
    let stopped = false;
    const beat = async () => {
      const { data, error } = await supabase.rpc("watch_broadcast", { _room: roomId });
      if (stopped) return;
      if (error) {
        setWatch("refused");
        setWatchNote(liveTogetherError(error.message));
        // An ended broadcast is no longer readable, so the room itself is checked again.
        if (error.message.includes("not live")) refresh();
      }
      else if (data === "watching") { setWatch("watching"); setWatchNote(null); }
    };
    beat();
    const t = setInterval(beat, 30_000);
    return () => { stopped = true; clearInterval(t); };
  }, [canWatch, roomId, watchTry, refresh]);
  const watching = canWatch && watch === "watching";

  const call = useHangoutCall(roomId, user?.id ?? null, peerIds, onCamera || watching, {
    watchOnly: !onCamera,
    allowViewers: onCamera,
    cameraMaxBitrate: bitrates.camera,
    viewerMaxBitrate: bitrates.viewer,
  });
  useEffect(() => { setAudience(isHost ? call.viewerCount : 0); }, [isHost, call.viewerCount]);

  // Losing the host's camera usually means the broadcast ended: ask straight away rather than at the next check-in.
  const hostConnected = !!room && !!call.connected[room.host_id];
  const hadHost = useRef(false);
  useEffect(() => {
    if (hostConnected) { hadHost.current = true; return; }
    if (hadHost.current && watching) { hadHost.current = false; setWatchTry((n) => n + 1); }
  }, [hostConnected, watching]);

  const { lines, sendLine } = useHangoutChat(roomId, !!user && !!room, loadMembers);
  useEffect(() => { if (invited.length) loadMembers(invited); }, [invited.join(","), loadMembers]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (waiting.length) loadMembers(waiting); }, [waiting.join(","), loadMembers]); // eslint-disable-line react-hooks/exhaustive-deps

  const scrollRef = useRef<HTMLDivElement>(null);
  const [chatText, setChatText] = useState("");
  const [heartTrigger, setHeartTrigger] = useState(0);
  const [busy, setBusy] = useState(false);
  const [soundOn, setSoundOn] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [friendSearch, setFriendSearch] = useState("");
  const [waitingOpen, setWaitingOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(true);
  // Each person chooses for themselves which camera to enlarge.
  const [spotlight, setSpotlight] = useState<string | null>(null);
  const friends = useFriends(user?.id, inviteOpen && isHost);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [lines.length, chatOpen]);

  // Closing the tab ends the broadcast for the host and frees a guest's or watcher's place.
  const exitRef = useRef<() => void>(() => {});
  exitRef.current = () => {
    if (!live) return;
    if (role === "host") endRoom().catch(() => {});
    else if (role === "guest") leave().catch(() => {});
    else {
      // Leaving also gives up a place in the waiting room.
      if (role === "waiting") leave().catch(() => {});
      if (watching) supabase.rpc("stop_watching_broadcast", { _room: roomId }).then(() => {});
    }
  };
  useEffect(() => {
    const onHide = () => exitRef.current();
    window.addEventListener("pagehide", onHide);
    return () => window.removeEventListener("pagehide", onHide);
  }, []);

  const run = async (fn: () => Promise<void>, ok?: string) => {
    setBusy(true);
    try { await fn(); if (ok) toast.success(ok); }
    catch (e: any) { toast.error(liveTogetherError(e?.message)); }
    finally { setBusy(false); }
  };

  const goBack = () => { exitRef.current(); navigate("/live"); };

  const onShare = async () => {
    const url = `${window.location.origin}/live/${roomId}`;
    try {
      if (navigator.share) await navigator.share({ title: room?.title ?? LIVE_TOGETHER_NAME, url });
      else { await navigator.clipboard.writeText(url); toast.success("Link copied"); }
    } catch { /* share cancelled */ }
  };

  const report = async (memberId: string) => {
    if (!user) return;
    const { error } = await supabase.from("reports").insert({
      reporter_id: user.id, target_type: "user", target_id: memberId,
      reason: "live_hangout", details: `Reported during Go Live Together ${roomId}`,
    });
    if (error) toast.error("Couldn't send the report"); else toast.success("Reported — our team will review it");
  };

  const submitChat = async () => {
    const text = chatText.trim();
    if (!text) return;
    if (!user) { toast.error("Sign in to chat"); return; }
    setChatText("");
    try { await sendLine(text); }
    catch (e: any) {
      toast.error(String(e?.message ?? "").includes("row-level security") ? "You can't post in this chat." : "Message not sent");
      setChatText(text);
    }
  };

  const shownFriends = useMemo(() => {
    const q = friendSearch.trim().toLowerCase();
    const all = friends.data ?? [];
    return q ? all.filter((f) => f.username.toLowerCase().includes(q) || (f.display_name ?? "").toLowerCase().includes(q)) : all;
  }, [friends.data, friendSearch]);

  if (loading) {
    return (
      <div className="fixed inset-0 bg-black flex items-center justify-center z-50" role="status" aria-label="Loading the broadcast">
        <Loader2 className="w-6 h-6 animate-spin text-primary" />
      </div>
    );
  }

  // A planned event waits here until its host starts it.
  if (room && isBroadcast && room.status === "scheduled") {
    return (
      <LiveEventLobby
        roomId={roomId}
        room={room}
        isHost={isHost}
        hostName={members[room.host_id]?.username ?? "the host"}
        refresh={refresh}
        onCancel={endRoom}
      />
    );
  }

  if (!room || !isBroadcast || !live) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center gap-4 p-6">
        <p className="text-muted-foreground" data-testid="together-ended">
          {(room && isBroadcast) || sawBroadcast.current ? "This broadcast has ended." : "This live stream isn't available."}
        </p>
        <button onClick={() => navigate("/live")} className="action-button action-button-primary">Back to Live</button>
      </div>
    );
  }

  const streamFor = (id: string) => (id === user?.id ? call.localStream : call.remoteStreams[id]);
  const stateFor = (id: string) =>
    id === user?.id ? { muted: call.muted, camOff: call.camOff } : call.peerStates[id] ?? { muted: false, camOff: false };
  const connectedView = onCamera || watching;
  const seats = openSeats(guests);
  // One shared view that grows with the cameras: cameras first, then invitations still waiting, then one seat to fill.
  const places: ({ kind: "camera" | "invited"; id: string } | { kind: "open" })[] = [
    ...cameras.map((id) => ({ kind: "camera" as const, id })),
    ...(isHost ? invited.map((id) => ({ kind: "invited" as const, id })) : []),
  ];
  if (isHost && seats > 0) places.push({ kind: "open" });
  const focused = spotlight && cameras.includes(spotlight) && cameras.length > 1 ? spotlight : null;
  const shownPlaces = focused ? places.filter((p) => !(p.kind === "camera" && p.id === focused)) : places;
  const shape = gridShape(places.length);
  const guestStatus = (id: string) => guests.find((g) => g.user_id === id)?.status;
  const audienceCount = watchingCount(room.viewer_count, cameras.length);
  const hostName = members[room.host_id]?.username ?? "the host";

  return (
    <div className="fixed inset-0 bg-black flex justify-center z-50 h-[100dvh] w-screen overflow-hidden">
      <div className="relative w-full h-full max-w-md mx-auto flex flex-col pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
        <div className="relative z-20 p-3 flex items-center justify-between">
          <button onClick={goBack} className="neo-button-icon p-2 bg-background/40 backdrop-blur-sm" aria-label="Back">
            <ChevronLeft className="w-5 h-5 text-white" />
          </button>
          <div className="flex items-center gap-2">
            <LiveBadge />
            <span className="px-2 py-0.5 rounded-md bg-black/50 text-white text-[11px] font-semibold flex items-center gap-1" data-testid="together-cameras">
              <Users className="w-3 h-3" aria-hidden /> {cameras.length}<span className="sr-only"> on camera</span>
            </span>
            <span className="px-2 py-0.5 rounded-md bg-black/50 text-white text-[11px] font-semibold flex items-center gap-1" data-testid="together-audience">
              <Eye className="w-3 h-3" aria-hidden /> {audienceCount}<span className="sr-only"> watching</span>
            </span>
          </div>
          <button onClick={onShare} className="neo-button-icon p-2 bg-background/40 backdrop-blur-sm" aria-label="Share">
            <Share2 className="w-5 h-5 text-white" />
          </button>
        </div>

        <div className="px-3 pb-2">
          <p className="text-[10px] uppercase tracking-wider font-bold text-primary">{room.post_id ? "Live event" : LIVE_TOGETHER_NAME}</p>
          <h1 className="text-sm text-white font-semibold line-clamp-1">{room.title}</h1>
          {/* The event's post and items, and the playlist linked to the broadcast */}
          <div className="mt-1.5 flex items-center gap-2 overflow-x-auto empty:hidden">
            <LiveEventChips roomId={roomId} room={room} isHost={isHost} />
            <RoomPlaylist roomId={roomId} room={room} isHost={isHost} canHear={onCamera || (watching && soundOn)} refresh={refresh} />
          </div>
        </div>

        {/* One shared view: every camera, or one enlarged with the rest in a row */}
        <div className="relative flex-1 min-h-0 mx-3 flex flex-col gap-2" role="group" aria-label="Cameras" data-testid="together-view" data-layout={focused ? "spotlight" : `${shape.cols}x${shape.rows}`}>
          <FloatingHearts trigger={heartTrigger} />
          {focused && (
            <div className="relative flex-1 min-h-0" data-testid="together-spotlight">
              <Tile
                member={members[focused]}
                stream={streamFor(focused)}
                isMe={focused === user?.id}
                inCall={connectedView}
                muted={stateFor(focused).muted}
                camOff={stateFor(focused).camOff}
                connected={call.connected[focused]}
                label={focused === room.host_id ? "Host" : undefined}
                avatarSize="w-20 h-20"
                silent={!onCamera && !soundOn}
              >
                <button
                  onClick={() => setSpotlight(null)}
                  className="absolute top-1.5 right-1.5 neo-button-icon p-2 bg-background/40 backdrop-blur-sm"
                  aria-label="Show all cameras the same size"
                >
                  <Minimize2 className="w-3.5 h-3.5 text-white" />
                </button>
              </Tile>
            </div>
          )}
          <div
            className={focused ? "flex gap-2 h-24 shrink-0 overflow-x-auto" : "grid gap-2 flex-1 min-h-0"}
            style={focused ? undefined : {
              gridTemplateColumns: `repeat(${shape.cols}, minmax(0, 1fr))`,
              gridTemplateRows: `repeat(${shape.rows}, minmax(0, 1fr))`,
            }}
          >
          {shownPlaces.map((place, i) => {
            const cell = focused ? "relative w-20 h-full shrink-0" : "relative min-h-0 min-w-0";

            if (place.kind === "camera") {
              const id = place.id;
              const name = members[id]?.username ?? "member";
              return (
                <div key={id} className={cell}>
                <Tile
                  member={members[id]}
                  stream={streamFor(id)}
                  isMe={id === user?.id}
                  inCall={connectedView}
                  muted={stateFor(id).muted}
                  camOff={stateFor(id).camOff}
                  connected={call.connected[id]}
                  label={id === room.host_id ? "Host" : undefined}
                  avatarSize={focused || places.length > 4 ? "w-10 h-10" : "w-14 h-14"}
                  silent={!onCamera && !soundOn}
                >
                  <div className="absolute bottom-1.5 right-1.5 flex items-center gap-1">
                    {cameras.length > 1 && (
                      <button onClick={() => setSpotlight(id)} className="neo-button-icon p-2 bg-background/40 backdrop-blur-sm" aria-label={`Make ${name} larger`}>
                        <Maximize2 className="w-3 h-3 text-white" />
                      </button>
                    )}
                    {!focused && user && id !== user.id && (
                      <button onClick={() => report(id)} className="neo-button-icon p-2 bg-background/40 backdrop-blur-sm" aria-label={`Report ${name}`}>
                        <Flag className="w-3 h-3 text-white" />
                      </button>
                    )}
                    {!focused && isHost && id !== room.host_id && (
                      <button
                        onClick={() => run(() => removeGuest(id), "Removed from the broadcast")}
                        className="neo-button-icon p-2 bg-background/40 backdrop-blur-sm"
                        aria-label={`Remove ${name}`}
                      >
                        <X className="w-3 h-3 text-white" />
                      </button>
                    )}
                  </div>
                </Tile>
                </div>
              );
            }
            if (place.kind === "invited") {
              const name = members[place.id]?.username ?? "member";
              return (
                <div key={place.id} className={`${cell} rounded-2xl overflow-hidden ring-1 ring-white/10 bg-zinc-900 flex flex-col items-center justify-center gap-1 text-white/80`} data-testid={`together-invited-${name}`}>
                  <Avatar member={members[place.id]} size={focused ? "w-7 h-7" : "w-10 h-10"} />
                  <span className="text-[11px] font-semibold truncate max-w-[90%]">@{name}</span>
                  <span className="text-[10px] text-white/60 flex items-center gap-1"><Loader2 className="w-3 h-3 animate-spin" aria-hidden /> Invited</span>
                  <button disabled={busy} onClick={() => run(() => cancelInvite(place.id))} className="action-button px-3 py-1 text-[11px]" aria-label={`Cancel the invitation to ${name}`}>
                    Cancel
                  </button>
                </div>
              );
            }
            return (
              <button
                key={`open-${i}`}
                onClick={() => setInviteOpen(true)}
                className={`${cell} rounded-2xl overflow-hidden ring-1 ring-white/10 bg-black/60 flex flex-col items-center justify-center gap-1.5 text-white/80`}
                aria-label="Invite a friend on camera"
              >
                <span className="neo-button-icon p-2.5"><UserPlus className="w-4 h-4 text-primary" /></span>
                <span className="text-[11px] font-semibold">{seats} {seats === 1 ? "seat" : "seats"} open</span>
              </button>
            );
          })}
          </div>
        </div>

        {/* An invitation waiting for this member */}
        <div aria-live="polite">
          {role === "invited" && (
            <div className="mx-3 mt-2 neo-card rounded-xl px-3 py-2 flex items-center gap-2" data-testid="together-invitation">
              <p className="text-xs flex-1 min-w-0">
                <span className="font-semibold">@{hostName}</span> invited you on camera
              </p>
              <button disabled={busy} onClick={() => run(() => respondInvite(true))} className="action-button action-button-primary px-3 py-1.5 text-xs">
                Join on camera
              </button>
              <button disabled={busy} onClick={() => run(() => respondInvite(false))} className="action-button px-3 py-1.5 text-xs">
                Not now
              </button>
            </div>
          )}
          {amWaiting && (
            <div className="mx-3 mt-2 neo-card rounded-xl px-3 py-2 flex items-center gap-2" data-testid="together-in-waiting-room">
              <DoorOpen className="w-4 h-4 text-primary shrink-0" aria-hidden />
              <p className="text-xs flex-1 min-w-0">You're in the waiting room. <span className="font-semibold">@{hostName}</span> will let you in.</p>
              <button disabled={busy} onClick={() => run(() => leave())} className="action-button px-3 py-1.5 text-xs">
                Leave waiting room
              </button>
            </div>
          )}
          {isHost && waiting.length > 0 && (
            <button
              onClick={() => setWaitingOpen(true)}
              className="mx-3 mt-2 w-[calc(100%-1.5rem)] neo-card rounded-xl px-3 py-2 flex items-center gap-2 text-left"
              data-testid="together-waiting-banner"
            >
              <DoorOpen className="w-4 h-4 text-primary shrink-0" aria-hidden />
              <span className="text-xs flex-1 min-w-0">
                <span className="font-semibold">{waiting.length}</span> {waiting.length === 1 ? "person is" : "people are"} in the waiting room
              </span>
              <span className="text-xs font-semibold text-primary">Review</span>
            </button>
          )}
        </div>

        {/* Audience chat */}
        <div className="relative z-10 mx-3 mt-2 rounded-xl bg-white/5 ring-1 ring-white/10 flex flex-col min-h-0">
          <button
            onClick={() => setChatOpen((open) => !open)}
            aria-expanded={chatOpen}
            aria-controls="together-chat"
            className="flex items-center justify-between gap-2 px-3 py-1.5 text-left"
          >
            <span className="text-[11px] font-semibold text-white">
              Live chat <span className="text-white/60 font-normal">· {audienceCount} watching</span>
            </span>
            <span className="text-[11px] text-white/70 flex items-center gap-1">
              {chatOpen ? "Hide" : "Show"}
              {chatOpen ? <ChevronDown className="w-3.5 h-3.5" aria-hidden /> : <ChevronUp className="w-3.5 h-3.5" aria-hidden />}
            </span>
          </button>
          <div
            id="together-chat"
            ref={scrollRef}
            className={chatOpen ? "h-[22dvh] overflow-y-auto px-3 pb-2 space-y-1.5" : "h-5 overflow-hidden px-3 pb-1"}
            role="log"
            aria-label="Live chat"
            data-testid="together-chat"
          >
            {lines.length === 0 && <p className="text-[11px] text-white/50">No messages yet. Say hello.</p>}
            {(chatOpen ? lines : lines.slice(-1)).map((l) => {
              const name = members[l.user_id]?.username ?? "member";
              const badge = chatBadge(l.user_id, room.host_id, cameras);
              const removed = guestStatus(l.user_id) === "removed";
              return (
                <div key={l.id} className="flex items-start gap-1.5" data-testid={`together-chat-${l.kind}`}>
                  <p className={`flex-1 min-w-0 text-xs leading-snug break-words ${l.kind === "chat" ? "text-white/90" : "text-white/60 italic"}`}>
                    <span className="font-semibold mr-1">@{name}</span>
                    {badge && l.kind === "chat" && <span className="mr-1 text-[9px] uppercase tracking-wide font-extrabold text-primary">{badge}</span>}
                    {l.kind === "chat" ? l.body : l.kind === "join" ? "joined on camera" : "left the cameras"}
                  </p>
                  {chatOpen && isHost && l.kind === "chat" && l.user_id !== user?.id && (
                    removed ? (
                      <span className="text-[10px] text-white/50 shrink-0">Removed</span>
                    ) : (
                      <button
                        disabled={busy}
                        onClick={() => run(() => removeGuest(l.user_id), `@${name} was removed from the broadcast`)}
                        className="shrink-0 p-1 rounded-full text-white/60 hover:text-white"
                        aria-label={`Remove ${name} from the broadcast`}
                      >
                        <X className="w-3 h-3" aria-hidden />
                      </button>
                    )
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {call.mediaError && onCamera && (
          <p className="mx-3 mt-1 text-[11px] text-red-400" role="alert" data-testid="together-media-error">{call.mediaError}</p>
        )}

        {/* Camera or audience controls */}
        <div className="relative z-20 px-3 pt-2">
          {onCamera ? (
            <div className="flex items-center justify-center gap-3">
              <button onClick={call.toggleMute} className="neo-button-icon p-2.5 rounded-full" aria-label={call.muted ? "Unmute microphone" : "Mute microphone"}>
                {call.muted ? <MicOff className="w-4 h-4 text-red-400" /> : <Mic className="w-4 h-4 text-white" />}
              </button>
              <button onClick={call.toggleCamera} className="neo-button-icon p-2.5 rounded-full" aria-label={call.camOff ? "Turn camera on" : "Turn camera off"}>
                {call.camOff ? <VideoOff className="w-4 h-4 text-red-400" /> : <Video className="w-4 h-4 text-white" />}
              </button>
              {isHost && seats > 0 && (
                <button onClick={() => setInviteOpen(true)} className="action-button action-button-primary px-3 py-2 text-xs flex items-center gap-1.5">
                  <UserPlus className="w-4 h-4" aria-hidden /> Invite
                </button>
              )}
              {isHost && (
                <button onClick={() => setWaitingOpen(true)} className="action-button px-3 py-2 text-xs flex items-center gap-1.5" aria-label={`Waiting room, ${waiting.length} waiting`}>
                  <DoorOpen className="w-4 h-4" aria-hidden /> {waiting.length}
                </button>
              )}
              <button
                disabled={busy}
                onClick={() => run(async () => { await (isHost ? endRoom() : leave()); navigate("/live"); })}
                className="action-button px-4 py-2 text-xs flex items-center gap-1.5 text-red-400"
              >
                <PhoneOff className="w-4 h-4" aria-hidden /> {isHost ? "End broadcast" : "Leave"}
              </button>
            </div>
          ) : !user ? (
            <button onClick={() => navigate("/auth")} className="action-button action-button-primary w-full py-2 text-sm">Sign in to watch</button>
          ) : role === "removed" ? (
            <p className="text-xs text-white/70 text-center py-2">The host removed you from this broadcast.</p>
          ) : watch === "refused" ? (
            <div className="flex items-center justify-between gap-2" role="status">
              <span className="text-xs text-white/80" data-testid="together-refused">{watchNote} You can still follow and join the chat.</span>
              <button onClick={() => { setWatch("idle"); setWatchTry((n) => n + 1); }} className="action-button px-3 py-1.5 text-xs">Try again</button>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-white/80 flex items-center gap-2" role="status" data-testid="together-watching">
                {watching ? <><Eye className="w-4 h-4 text-primary" aria-hidden /> You're watching</> : <><Loader2 className="w-4 h-4 animate-spin text-primary" aria-hidden /> Joining the audience…</>}
              </span>
              <button
                onClick={() => setSoundOn((on) => !on)}
                aria-pressed={soundOn}
                className="action-button px-3 py-1.5 text-xs flex items-center gap-1.5"
              >
                {soundOn ? <Volume2 className="w-4 h-4" aria-hidden /> : <VolumeX className="w-4 h-4" aria-hidden />}
                {soundOn ? "Sound on" : "Turn sound on"}
              </button>
              {role !== "invited" && !amWaiting && (
                <button
                  disabled={busy}
                  onClick={() => run(() => requestBroadcastSeat())}
                  className="action-button action-button-primary px-3 py-1.5 text-xs flex items-center gap-1.5"
                >
                  <Video className="w-4 h-4" aria-hidden /> Ask to join
                </button>
              )}
            </div>
          )}
        </div>

        {/* Chat input */}
        <div className={`relative z-20 px-3 pb-3 pt-2 items-center gap-2 ${role === "removed" ? "hidden" : "flex"}`}>
          <input
            value={chatText}
            onChange={(e) => setChatText(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") submitChat(); }}
            placeholder="Say something…"
            aria-label="Chat message"
            maxLength={300}
            className="flex-1 min-w-0 neo-card-inset rounded-full px-4 py-2 bg-transparent outline-none text-sm text-white placeholder:text-white/50"
          />
          <button onClick={submitChat} className="neo-button-icon p-2.5 rounded-full" aria-label="Send message">
            <Send className="w-4 h-4 text-primary" />
          </button>
          <button onClick={() => setHeartTrigger((n) => n + 1)} className="neo-button-icon p-2.5 rounded-full" aria-label="Send a heart">
            <Heart className="w-4 h-4 text-red-400 fill-red-400" />
          </button>
        </div>
      </div>

      {/* Host: invite friends on camera */}
      <Dialog open={inviteOpen && isHost} onOpenChange={setInviteOpen}>
        <DialogContent className="neo-card border-0 max-w-md w-[95vw] rounded-3xl p-4">
          <DialogHeader>
            <DialogTitle>Invite friends on camera</DialogTitle>
            <DialogDescription>
              {seats > 0
                ? `${seats} of ${MAX_LIVE_TOGETHER_GUESTS} seats open. Each friend accepts before their camera joins.`
                : "Every seat is taken or waiting for an answer."}
            </DialogDescription>
          </DialogHeader>
          <label className="neo-card-inset rounded-full px-3 py-2 flex items-center gap-2">
            <Search className="w-4 h-4 text-muted-foreground" aria-hidden />
            <input
              value={friendSearch}
              onChange={(e) => setFriendSearch(e.target.value)}
              placeholder="Search your friends"
              aria-label="Search your friends"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              className="flex-1 min-w-0 bg-transparent outline-none text-sm"
            />
          </label>
          <div className="max-h-72 overflow-y-auto space-y-1" data-testid="together-friends">
            {friends.isLoading ? (
              <p className="text-xs text-muted-foreground py-4 text-center" role="status">Loading your friends…</p>
            ) : friends.isError ? (
              <div className="py-4 text-center space-y-2" role="alert">
                <p className="text-xs text-muted-foreground">Your friends couldn't be loaded.</p>
                <button onClick={() => friends.refetch()} className="action-button px-3 py-1.5 text-xs">Try again</button>
              </div>
            ) : shownFriends.length === 0 ? (
              <p className="text-xs text-muted-foreground py-4 text-center">
                {friends.data?.length ? "No friend matches that search." : "You can invite people you follow or who follow you. Follow someone to invite them."}
              </p>
            ) : (
              shownFriends.map((f) => {
                const state = inviteState(f.id, guests);
                return (
                  <div key={f.id} className="flex items-center gap-3 py-1.5">
                    <Avatar member={f} size="w-9 h-9" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold truncate">@{f.username}</p>
                      {f.display_name && <p className="text-[11px] text-muted-foreground truncate">{f.display_name}</p>}
                    </div>
                    {state === "on_camera" ? (
                      <span className="text-xs text-muted-foreground">On camera</span>
                    ) : state === "invited" ? (
                      <button disabled={busy} onClick={() => run(() => cancelInvite(f.id))} className="action-button px-3 py-1.5 text-xs" aria-label={`Cancel the invitation to ${f.username}`}>
                        Invited · Cancel
                      </button>
                    ) : (
                      <button
                        disabled={busy || state === "full"}
                        onClick={() => run(() => invite(f.id), `Invitation sent to @${f.username}`)}
                        className="action-button action-button-primary px-3 py-1.5 text-xs disabled:opacity-50"
                        aria-label={`Invite ${f.username}`}
                      >
                        Invite
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Host: the waiting room */}
      <Dialog open={waitingOpen && isHost} onOpenChange={setWaitingOpen}>
        <DialogContent className="neo-card border-0 max-w-md w-[95vw] rounded-3xl p-4">
          <DialogHeader>
            <DialogTitle>Waiting room</DialogTitle>
            <DialogDescription>
              {seats > 0
                ? `Members asking to join on camera, longest wait first. ${seats} of ${MAX_LIVE_TOGETHER_GUESTS} seats open.`
                : "Every seat is taken. Remove someone or cancel an invitation to let another person in."}
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-72 overflow-y-auto space-y-1" data-testid="together-waiting-room" aria-live="polite">
            {waiting.length === 0 ? (
              <p className="text-xs text-muted-foreground py-4 text-center">Nobody is waiting. People watching can ask to join on camera.</p>
            ) : (
              waiting.map((id) => {
                const m = members[id];
                const name = m?.username ?? "member";
                return (
                  <div key={id} className="flex items-center gap-3 py-1.5" data-testid={`together-waiting-${name}`}>
                    <Avatar member={m} size="w-9 h-9" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold truncate">@{name}</p>
                      {m?.display_name && <p className="text-[11px] text-muted-foreground truncate">{m.display_name}</p>}
                    </div>
                    <button
                      disabled={busy || seats === 0}
                      onClick={() => run(() => respondBroadcastRequest(id, true))}
                      className="action-button action-button-primary px-3 py-1.5 text-xs disabled:opacity-50"
                      aria-label={`Admit ${name}`}
                    >
                      Admit
                    </button>
                    <button
                      disabled={busy}
                      onClick={() => run(() => respondBroadcastRequest(id, false))}
                      className="action-button px-3 py-1.5 text-xs"
                      aria-label={`Decline ${name}`}
                    >
                      Decline
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default LiveTogetherRoom;
