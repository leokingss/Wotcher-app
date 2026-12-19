import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { GuestStatus, isHangoutMembershipActivity, isInCall, keepsOwnOffer, myHangoutRole } from "@/lib/hangout";

export interface HangoutRoomRow {
  id: string;
  host_id: string;
  title: string;
  status: string;
  kind: string;
  auto_join: boolean;
  sync_track_id: string | null;
  sync_playing: boolean;
  sync_position_seconds: number;
  sync_changed_at: string;
  sync_revision: number;
  viewer_count: number;
  /** A live event is a broadcast about one of the host's posts. */
  post_id: string | null;
  /** The shared playlist linked to a broadcast. */
  playlist_id: string | null;
  starts_at: string;
  description: string | null;
}
export interface HangoutGuest { user_id: string; status: GuestStatus; updated_at?: string }
export interface HangoutMember { id: string; username: string; display_name: string | null; avatar_url: string | null }

const tag = () => Math.random().toString(36).slice(2);

/** Room details, guest list and seat actions, kept current while the room is open. */
export const useHangoutRoom = (roomId: string, extraViewers = 0) => {
  const { user } = useAuth();
  const [room, setRoom] = useState<HangoutRoomRow | null>(null);
  const [guests, setGuests] = useState<HangoutGuest[]>([]);
  const [members, setMembers] = useState<Record<string, HangoutMember>>({});
  const [loading, setLoading] = useState(true);
  const membersRef = useRef(members);
  membersRef.current = members;

  const loadMembers = useCallback(async (ids: string[]) => {
    const missing = [...new Set(ids)].filter((id) => !membersRef.current[id]);
    if (missing.length === 0) return;
    const { data } = await supabase
      .from("profile_directory")
      .select("id, username, display_name, avatar_url")
      .in("id", missing);
    if (data?.length) {
      setMembers((prev) => {
        const next = { ...prev };
        (data as any[]).forEach((m) => { next[m.id] = m; });
        return next;
      });
    }
  }, []);

  const load = useCallback(async () => {
    const { data: r } = await supabase
      .from("live_rooms")
      .select("id, host_id, title, status, kind, auto_join, sync_track_id, sync_playing, sync_position_seconds, sync_changed_at, sync_revision, viewer_count, post_id, playlist_id, starts_at, description")
      .eq("id", roomId)
      .maybeSingle();
    setRoom((r as HangoutRoomRow) ?? null);
    let g: HangoutGuest[] = [];
    if (r && user) {
      const { data } = await supabase
        .from("live_room_guests")
        .select("user_id, status, updated_at")
        .eq("room_id", roomId);
      g = (data ?? []) as HangoutGuest[];
    }
    setGuests(g);
    if (r) await loadMembers([r.host_id, ...g.map((x) => x.user_id)]);
    setLoading(false);
  }, [roomId, user, loadMembers]);

  useEffect(() => { setLoading(true); load(); }, [load]);

  useEffect(() => {
    let timer: number | undefined;
    const ring = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(load, 150);
    };
    const channel = supabase
      .channel(`hangout-room-${roomId}-${tag()}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "live_room_guests", filter: `room_id=eq.${roomId}` }, ring)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "live_room_guests", filter: `room_id=eq.${roomId}` }, ring)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "live_rooms", filter: `id=eq.${roomId}` }, ring)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "live_chat", filter: `room_id=eq.${roomId}` },
        (payload) => { if (isHangoutMembershipActivity((payload.new as any).kind)) ring(); },
      )
      .subscribe();
    return () => {
      window.clearTimeout(timer);
      supabase.removeChannel(channel);
    };
  }, [roomId, load]);

  const role = room ? myHangoutRole(user?.id, room.host_id, guests) : "visitor";
  const live = room?.status === "live";

  const act = useCallback(async (fn: () => PromiseLike<{ error: { message: string } | null }>) => {
    const { error } = await fn();
    await load();
    if (error) throw new Error(error.message);
  }, [load]);

  const requestSeat = useCallback(() => act(() => supabase.rpc("request_hangout_seat", { _room: roomId })), [act, roomId]);
  const respond = useCallback((userId: string, approve: boolean) =>
    act(() => supabase.rpc("respond_hangout_request", { _room: roomId, _user: userId, _approve: approve })), [act, roomId]);
  const removeGuest = useCallback((userId: string) =>
    act(() => supabase.rpc("remove_hangout_guest", { _room: roomId, _user: userId })), [act, roomId]);
  const leave = useCallback(() => act(() => supabase.rpc("leave_hangout", { _room: roomId })), [act, roomId]);
  // Go Live Together: the host invites friends on camera and they accept or decline.
  const invite = useCallback((userId: string) =>
    act(() => supabase.rpc("invite_to_broadcast", { _room: roomId, _user: userId })), [act, roomId]);
  const cancelInvite = useCallback((userId: string) =>
    act(() => supabase.rpc("cancel_broadcast_invite", { _room: roomId, _user: userId })), [act, roomId]);
  const respondInvite = useCallback((accept: boolean) =>
    act(() => supabase.rpc("respond_broadcast_invite", { _room: roomId, _accept: accept })), [act, roomId]);
  // Go Live Together waiting room: a member asks to come on camera and the host admits or declines.
  const requestBroadcastSeat = useCallback(() => act(() => supabase.rpc("request_broadcast_seat", { _room: roomId })), [act, roomId]);
  const respondBroadcastRequest = useCallback((userId: string, admit: boolean) =>
    act(() => supabase.rpc("respond_broadcast_request", { _room: roomId, _user: userId, _admit: admit })), [act, roomId]);
  const endRoom = useCallback(() =>
    act(() => supabase.from("live_rooms")
      .update({ status: "ended", is_live: false, ends_at: new Date().toISOString() })
      .eq("id", roomId)), [act, roomId]);

  // The host keeps the room marked as active; rooms that stop refreshing drop off the live page.
  const approvedCount = guests.filter((g) => g.status === "approved").length;
  useEffect(() => {
    if (role !== "host" || !live) return;
    const beat = () => supabase.from("live_rooms").update({ viewer_count: approvedCount + 1 + extraViewers }).eq("id", roomId).then(() => {});
    beat();
    const t = setInterval(beat, 30_000);
    return () => clearInterval(t);
  }, [role, live, roomId, approvedCount, extraViewers]);

  return { room, guests, members, loading, role, live, loadMembers, refresh: load, requestSeat, respond, removeGuest, leave, endRoom, invite, cancelInvite, respondInvite, requestBroadcastSeat, respondBroadcastRequest };
};

type SignalKind = "offer" | "answer" | "ice" | "state" | "bye";
interface Peer { pc: RTCPeerConnection; pendingIce: RTCIceCandidateInit[]; since: number }
export interface CallOptions {
  /** Receive the cameras without sending one (someone watching a Go Live Together broadcast). */
  watchOnly?: boolean;
  /** People on camera also send their camera to members who are only watching. */
  allowViewers?: boolean;
  /** Cap on the picture sent to each other camera; none when left out. */
  cameraMaxBitrate?: number;
  /** Cap on the picture sent to each person watching. */
  viewerMaxBitrate?: number;
}
/** Each person watching costs every camera one more upload, so those streams are kept light. */
const VIEWER_MAX_BITRATE = 350_000;
const setVideoBitrate = (pc: RTCPeerConnection, max: number | undefined) => {
  pc.getSenders().forEach((sender) => {
    if (sender.track?.kind !== "video") return;
    try {
      const params = sender.getParameters();
      if (!params.encodings?.length) return;
      if (max) params.encodings[0].maxBitrate = max; else delete params.encodings[0].maxBitrate;
      sender.setParameters(params).catch(() => {});
    } catch { /* not negotiated yet */ }
  });
};
export interface PeerState { muted: boolean; camOff: boolean }

const ICE_SERVERS: RTCIceServer[] = [
  { urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] },
];

/**
 * Camera and microphone connections between everyone in the room. Each pair of
 * members connects directly; connection messages travel through the backend and
 * can only be read by the member they are addressed to.
 */
export const useHangoutCall = (roomId: string, myId: string | null, peerIds: string[], active: boolean, opts: CallOptions = {}) => {
  const watchOnly = !!opts.watchOnly;
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const [peerStates, setPeerStates] = useState<Record<string, PeerState>>({});
  const [connected, setConnected] = useState<Record<string, boolean>>({});
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [camOff, setCamOff] = useState(false);

  const peers = useRef(new Map<string, Peer>());
  const localRef = useRef<MediaStream | null>(null);
  const peerIdsRef = useRef(peerIds);
  peerIdsRef.current = peerIds;
  const stateRef = useRef({ muted: false, camOff: false });
  const sendChain = useRef<Promise<unknown>>(Promise.resolve());
  const handleChain = useRef<Promise<unknown>>(Promise.resolve());
  const readyRef = useRef(false);
  const activeRef = useRef(active);
  activeRef.current = active;
  const watchOnlyRef = useRef(watchOnly);
  watchOnlyRef.current = watchOnly;
  const allowViewersRef = useRef(!!opts.allowViewers);
  allowViewersRef.current = !!opts.allowViewers;
  // Members who are watching rather than on camera; they are not in the guest list.
  const viewerSet = useRef(new Set<string>());
  const capsRef = useRef({ camera: opts.cameraMaxBitrate, viewer: opts.viewerMaxBitrate ?? VIEWER_MAX_BITRATE });
  capsRef.current = { camera: opts.cameraMaxBitrate, viewer: opts.viewerMaxBitrate ?? VIEWER_MAX_BITRATE };
  const applyBitrate = useCallback((id: string) => {
    const pc = peers.current.get(id)?.pc;
    if (pc) setVideoBitrate(pc, viewerSet.current.has(id) ? capsRef.current.viewer : capsRef.current.camera);
  }, []);
  const [viewerIds, setViewerIds] = useState<string[]>([]);
  const syncViewers = useCallback(() => setViewerIds([...viewerSet.current]), []);
  const lastHello = useRef(new Map<string, number>());
  const peerKey = useMemo(() => [...peerIds].sort().join(","), [peerIds]);

  const send = useCallback((to: string, kind: SignalKind, payload: Record<string, unknown> = {}) => {
    if (!myId) return;
    sendChain.current = sendChain.current.then(() =>
      supabase.from("live_room_signals").insert({ room_id: roomId, from_user: myId, to_user: to, kind, payload: payload as any }),
    ).catch(() => {});
  }, [roomId, myId]);

  const closePeer = useCallback((id: string) => {
    const p = peers.current.get(id);
    if (p) {
      p.pc.onicecandidate = null;
      p.pc.ontrack = null;
      p.pc.onconnectionstatechange = null;
      p.pc.close();
      peers.current.delete(id);
    }
    setRemoteStreams((prev) => { const { [id]: _gone, ...rest } = prev; return rest; });
    setConnected((prev) => { const { [id]: _gone, ...rest } = prev; return rest; });
  }, []);

  const createPeer = useCallback((id: string): Peer => {
    closePeer(id);
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    const peer: Peer = { pc, pendingIce: [], since: Date.now() };
    peers.current.set(id, peer);
    localRef.current?.getTracks().forEach((t) => pc.addTrack(t, localRef.current!));
    pc.onicecandidate = (e) => { if (e.candidate) send(id, "ice", { candidate: e.candidate.toJSON() }); };
    pc.ontrack = (e) => {
      const stream = e.streams[0] ?? new MediaStream([e.track]);
      setRemoteStreams((prev) => ({ ...prev, [id]: stream }));
    };
    pc.onconnectionstatechange = () => {
      if (peers.current.get(id)?.pc !== pc) return;
      setConnected((prev) => ({ ...prev, [id]: pc.connectionState === "connected" }));
      if (pc.connectionState === "connected") applyBitrate(id);
      if (viewerSet.current.has(id) && (pc.connectionState === "failed" || pc.connectionState === "closed")) {
        viewerSet.current.delete(id);
        closePeer(id);
        syncViewers();
      }
    };
    return peer;
  }, [closePeer, send, syncViewers, applyBitrate]);

  const offerTo = useCallback(async (id: string) => {
    const { pc } = createPeer(id);
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    applyBitrate(id);
    send(id, "offer", { sdp: pc.localDescription?.toJSON() });
  }, [createPeer, send, applyBitrate]);

  const flushIce = async (peer: Peer) => {
    const queued = peer.pendingIce.splice(0);
    for (const c of queued) { try { await peer.pc.addIceCandidate(c); } catch { /* stale candidate */ } }
  };

  const handle = useCallback(async (row: { from_user: string; kind: SignalKind; payload: any }) => {
    const from = row.from_user;
    if (!myId || !readyRef.current) return;
    if (row.kind === "bye") {
      closePeer(from);
      if (viewerSet.current.delete(from)) syncViewers();
      return;
    }
    // Senders are already limited to people inside this room by the backend.

    if (row.kind === "state") {
      setPeerStates((prev) => ({ ...prev, [from]: { muted: !!row.payload?.muted, camOff: !!row.payload?.camOff } }));
      // A "hello" means the sender is ready and listening, so we start the connection.
      if (row.payload?.hello) {
        // Someone watching never starts a connection; the cameras offer theirs.
        if (watchOnlyRef.current) return;
        if (allowViewersRef.current && !peerIdsRef.current.includes(from)) {
          viewerSet.current.add(from);
          syncViewers();
        }
        await offerTo(from);
      }
      return;
    }
    if (row.kind === "offer") {
      if (allowViewersRef.current && !peerIdsRef.current.includes(from)) return;
      const existing = peers.current.get(from);
      if (existing?.pc.signalingState === "have-local-offer" && keepsOwnOffer(myId, from)) return;
      const peer = createPeer(from);
      await peer.pc.setRemoteDescription(row.payload.sdp);
      await flushIce(peer);
      const answer = await peer.pc.createAnswer();
      await peer.pc.setLocalDescription(answer);
      send(from, "answer", { sdp: peer.pc.localDescription?.toJSON() });
      send(from, "state", stateRef.current);
      return;
    }
    const peer = peers.current.get(from);
    if (!peer) return;
    if (row.kind === "answer") {
      if (peer.pc.signalingState !== "have-local-offer") return;
      await peer.pc.setRemoteDescription(row.payload.sdp);
      await flushIce(peer);
      send(from, "state", stateRef.current);
    } else if (row.kind === "ice" && row.payload?.candidate) {
      if (peer.pc.remoteDescription) {
        try { await peer.pc.addIceCandidate(row.payload.candidate); } catch { /* stale candidate */ }
      } else {
        peer.pendingIce.push(row.payload.candidate);
      }
    }
  }, [myId, closePeer, createPeer, offerTo, send, syncViewers]);

  const handleRef = useRef(handle);
  handleRef.current = handle;

  // Join the call: start camera and microphone, listen for connection messages, then say hello.
  useEffect(() => {
    if (!active || !myId) return;
    let cancelled = false;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    const myPeers = peers.current;

    (async () => {
      if (!watchOnly) {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 }, audio: true });
        } catch {
          if (!cancelled) setMediaError("Allow camera and microphone access to join the room.");
          return;
        }
        if (cancelled) { stream.getTracks().forEach((t) => t.stop()); return; }
        localRef.current = stream;
        setLocalStream(stream);
      }
      setMediaError(null);

      // Anything addressed to me from an earlier visit is out of date.
      await supabase.from("live_room_signals").delete().eq("room_id", roomId).eq("to_user", myId);
      if (cancelled) return;

      channel = supabase
        .channel(`hangout-signals-${roomId}-${myId}-${tag()}`)
        .on(
          "postgres_changes",
          { event: "INSERT", schema: "public", table: "live_room_signals", filter: `to_user=eq.${myId}` },
          (payload) => {
            const row = payload.new as any;
            if (row.room_id !== roomId) return;
            handleChain.current = handleChain.current.then(() => handleRef.current(row)).catch(() => {});
          },
        )
        .subscribe((status) => {
          if (status !== "SUBSCRIBED" || cancelled || readyRef.current) return;
          readyRef.current = true;
          peerIdsRef.current.forEach((id) => {
            lastHello.current.set(id, Date.now());
            send(id, "state", { ...stateRef.current, hello: true });
          });
        });
    })();

    return () => {
      cancelled = true;
      readyRef.current = false;
      [...myPeers.keys()].forEach((id) => {
        // Once the seat is gone the backend rejects more signals; membership
        // updates already make the other members close this connection.
        if (activeRef.current) send(id, "bye");
        closePeer(id);
      });
      if (channel) supabase.removeChannel(channel);
      localRef.current?.getTracks().forEach((t) => t.stop());
      localRef.current = null;
      setLocalStream(null);
      setPeerStates({});
      viewerSet.current.clear();
      setViewerIds([]);
    };
  }, [active, myId, roomId, send, closePeer, watchOnly]);

  // Someone watching keeps asking any camera they are not connected to, so a
  // friend who joins on camera later, or a dropped connection, comes back.
  useEffect(() => {
    if (!active || !watchOnly || !myId) return;
    const t = setInterval(() => {
      if (!readyRef.current) return;
      const now = Date.now();
      peerIdsRef.current.forEach((id) => {
        const state = peers.current.get(id)?.pc.connectionState;
        const since = peers.current.get(id)?.since ?? 0;
        const missing = !state || state === "failed" || state === "closed" || state === "disconnected"
          || (state !== "connected" && now - since > 12_000);
        if (!missing || now - (lastHello.current.get(id) ?? 0) < 6_000) return;
        lastHello.current.set(id, now);
        send(id, "state", { ...stateRef.current, hello: true });
      });
    }, 2_000);
    return () => clearInterval(t);
  }, [active, watchOnly, myId, send]);

  // Drop connections to members who are no longer in the room.
  useEffect(() => {
    // Someone who was watching and is now on camera gets the full-quality stream.
    peerIdsRef.current.forEach((id) => { viewerSet.current.delete(id); });
    [...peers.current.keys()].forEach((id) => {
      if (!peerIdsRef.current.includes(id) && !viewerSet.current.has(id)) closePeer(id);
    });
    // More or fewer cameras changes how light each picture has to be.
    [...peers.current.keys()].forEach(applyBitrate);
    syncViewers();
  }, [peerKey, closePeer, syncViewers, applyBitrate, opts.cameraMaxBitrate, opts.viewerMaxBitrate]);

  const publishState = useCallback((next: PeerState) => {
    stateRef.current = next;
    [...peers.current.keys()].forEach((id) => send(id, "state", { ...next }));
  }, [send]);

  const toggleMute = useCallback(() => {
    const next = !stateRef.current.muted;
    localRef.current?.getAudioTracks().forEach((t) => { t.enabled = !next; });
    setMuted(next);
    publishState({ ...stateRef.current, muted: next });
  }, [publishState]);

  const toggleCamera = useCallback(() => {
    const next = !stateRef.current.camOff;
    localRef.current?.getVideoTracks().forEach((t) => { t.enabled = !next; });
    setCamOff(next);
    publishState({ ...stateRef.current, camOff: next });
  }, [publishState]);

  const viewerCount = viewerIds.filter((id) => connected[id]).length;
  return { localStream, remoteStreams, peerStates, connected, mediaError, muted, camOff, toggleMute, toggleCamera, viewerCount };
};

export interface HangoutChatLine { id: string; user_id: string; body: string | null; kind: "chat" | "join" | "leave" }

/** Room chat, saved in the backend and delivered live to everyone in the room. */
export const useHangoutChat = (roomId: string, enabled: boolean, onNewAuthors: (ids: string[]) => void) => {
  const { user } = useAuth();
  const [lines, setLines] = useState<HangoutChatLine[]>([]);
  const authorsRef = useRef(onNewAuthors);
  authorsRef.current = onNewAuthors;

  useEffect(() => {
    if (!enabled) { setLines([]); return; }
    let active = true;
    supabase
      .from("live_chat")
      .select("id, user_id, body, kind")
      .eq("room_id", roomId)
      .in("kind", ["chat", "join", "leave"])
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(50)
      .then(({ data }) => {
        if (!active) return;
        const rows = ((data ?? []) as HangoutChatLine[]).reverse();
        setLines(rows);
        authorsRef.current(rows.map((r) => r.user_id));
      });
    const channel = supabase
      .channel(`hangout-chat-${roomId}-${tag()}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "live_chat", filter: `room_id=eq.${roomId}` },
        (payload) => {
          const row = payload.new as any;
          if (!["chat", "join", "leave"].includes(row.kind) || (row.kind === "chat" && !row.body)) return;
          authorsRef.current([row.user_id]);
          setLines((prev) => (prev.some((l) => l.id === row.id) ? prev : [...prev, row].slice(-200)));
        },
      )
      .subscribe();
    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, [roomId, enabled]);

  const sendLine = useCallback(async (text: string) => {
    const body = text.trim().slice(0, 300);
    if (!user || !body) return;
    const { error } = await supabase.from("live_chat").insert({ room_id: roomId, user_id: user.id, kind: "chat", body });
    if (error) throw new Error(error.message);
  }, [roomId, user]);

  return { lines, sendLine };
};
