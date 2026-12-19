import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, ReactNode } from "react";
import { toast } from "sonner";
import { isLibraryTrackId, nextInQueue, previousInQueue } from "@/lib/playerQueue";
import { needsListeningCorrection } from "@/lib/listening";
import { fetchTrackAudio } from "@/lib/trackAudio";
import { recordFeedMediaActivity, reportPlayTime } from "@/lib/feedActivity";
import { createPlayClock, PLAY_TIME_REPORT_MS } from "@/lib/playTime";

export interface PlayerTrack {
  id: string | number;
  title: string;
  artist: string;
  cover: string;
  /** Playable address. Uploaded songs without one are looked up by id. */
  audioUrl?: string | null;
  /** The caller plays the sound itself; the player only shows what is on. */
  external?: boolean;
}

interface PlayOptions {
  position?: number;
  autoplay?: boolean;
}

interface PlayerContextValue {
  track: PlayerTrack | null;
  /** Id of the song that is playing right now (null while paused). */
  playingId: string | number | null;
  isPlaying: boolean;
  /** True when the player itself is producing sound for the current song. */
  hasAudio: boolean;
  hasNext: boolean;
  play: (track: PlayerTrack, queue?: PlayerTrack[], options?: PlayOptions) => void;
  /** Follow a listening-room host without restarting the song on every update. */
  syncPlayback: (track: PlayerTrack, position: number, playing: boolean) => void;
  toggle: (track: PlayerTrack, queue?: PlayerTrack[]) => void;
  pause: () => void;
  resume: () => void;
  next: () => void;
  /** Back one song, or to the start of this one. */
  previous: () => void;
  stop: () => void;
  /** The shared audio element, for progress and seeking. */
  getAudio: () => HTMLAudioElement;
}

const PlayerContext = createContext<PlayerContextValue | null>(null);

export const PlayerProvider = ({ children }: { children: ReactNode }) => {
  const [track, setTrack] = useState<PlayerTrack | null>(null);
  const [queue, setQueue] = useState<PlayerTrack[]>([]);
  const [isPlaying, setIsPlaying] = useState(false);
  const [hasAudio, setHasAudio] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const tokenRef = useRef(0);
  const live = useRef({ track, queue, hasAudio, isPlaying });
  live.current = { track, queue, hasAudio, isPlaying };

  const getAudio = useCallback(() => {
    if (!audioRef.current) {
      const a = new Audio();
      a.preload = "auto";
      audioRef.current = a;
    }
    return audioRef.current;
  }, []);

  const silence = useCallback(() => {
    const audio = getAudio();
    audio.pause();
    audio.removeAttribute("src");
  }, [getAudio]);

  const stop = useCallback(() => {
    tokenRef.current++;
    silence();
    setTrack(null);
    setQueue([]);
    setIsPlaying(false);
    setHasAudio(false);
  }, [silence]);

  const fail = useCallback(() => {
    toast.error("This song can't be played right now");
    stop();
  }, [stop]);

  const play = useCallback((t: PlayerTrack, q?: PlayerTrack[], options?: PlayOptions) => {
    const audio = getAudio();
    const token = ++tokenRef.current;
    const autoplay = options?.autoplay ?? true;
    silence();
    setTrack(t);
    setQueue(q ?? []);
    setIsPlaying(autoplay);
    setHasAudio(false);

    const begin = (url: string) => {
      if (token !== tokenRef.current) return;
      setHasAudio(true);
      audio.src = url;
      const startAt = Math.max(0, options?.position ?? 0);
      if (startAt > 0) {
        const seek = () => { audio.currentTime = startAt; };
        if (audio.readyState >= 1) seek();
        else audio.addEventListener("loadedmetadata", seek, { once: true });
      }
      if (!autoplay) return;
      audio.play().catch((err) => {
        if (token !== tokenRef.current || err?.name === "AbortError") return;
        // The browser wants a tap first: keep the song ready in the player.
        if (err?.name === "NotAllowedError") setIsPlaying(false);
        else fail();
      });
    };

    if (t.external) return;
    if (t.audioUrl) return begin(t.audioUrl);
    if (!isLibraryTrackId(t.id)) return; // sample content: shown, not heard
    fetchTrackAudio(t.id).then((url) => {
      if (token !== tokenRef.current) return;
      if (url) begin(url);
      else fail();
    });
  }, [getAudio, silence, fail]);

  const pause = useCallback(() => {
    if (live.current.hasAudio) getAudio().pause();
    setIsPlaying(false);
  }, [getAudio]);

  const resume = useCallback(() => {
    if (!live.current.track) return;
    if (live.current.hasAudio) getAudio().play().catch(() => setIsPlaying(false));
    setIsPlaying(true);
  }, [getAudio]);

  const syncPlayback = useCallback((t: PlayerTrack, position: number, playing: boolean) => {
    const current = live.current;
    if (current.track?.id !== t.id || !current.hasAudio) {
      play(t, [], { position, autoplay: playing });
      return;
    }
    const audio = getAudio();
    if (needsListeningCorrection(audio.currentTime || 0, position)) audio.currentTime = position;
    if (playing && !current.isPlaying) resume();
    if (!playing && current.isPlaying) pause();
  }, [getAudio, play, pause, resume]);

  const toggle = useCallback((t: PlayerTrack, q?: PlayerTrack[]) => {
    const cur = live.current;
    if (cur.track?.id !== t.id) return play(t, q);
    if (!cur.hasAudio) return stop();
    if (cur.isPlaying) pause();
    else resume();
  }, [play, stop, pause, resume]);

  const next = useCallback(() => {
    const { queue: q, track: cur } = live.current;
    const following = nextInQueue(q, cur?.id);
    if (following) play(following, q);
    else stop();
  }, [play, stop]);

  const previous = useCallback(() => {
    const { queue: q, track: cur, hasAudio: sounding } = live.current;
    if (!cur) return;
    const audio = getAudio();
    const target = previousInQueue(q, cur.id, sounding ? audio.currentTime || 0 : 0);
    if (target !== "restart") return play(target, q);
    if (sounding) {
      audio.currentTime = 0;
      audio.play().catch(() => setIsPlaying(false));
      setIsPlaying(true);
    }
  }, [getAudio, play]);

  useEffect(() => {
    const audio = getAudio();
    const onEnded = () => next();
    const onError = () => { if (audio.getAttribute("src") && live.current.hasAudio) fail(); };
    // Listening time is counted for the song that was sounding, even after the player has moved on.
    const clock = createPlayClock();
    let heard: { id: string; length: number | null } | null = null;
    const flush = () => {
      const seconds = clock.take(Date.now());
      if (heard) void reportPlayTime({ kind: "listen", trackId: heard.id, seconds, mediaSeconds: heard.length });
    };
    const onStop = () => { clock.stop(Date.now()); flush(); };
    const onPlaying = () => {
      const current = live.current.track;
      if (!current || !isLibraryTrackId(current.id)) { heard = null; return; }
      if (heard && heard.id !== current.id) flush();
      heard = { id: String(current.id), length: Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : null };
      clock.start(Date.now());
      void recordFeedMediaActivity({ kind: "listen", trackId: current.id });
    };
    const timer = window.setInterval(() => { if (clock.running()) flush(); }, PLAY_TIME_REPORT_MS);
    audio.addEventListener("ended", onEnded);
    audio.addEventListener("error", onError);
    audio.addEventListener("playing", onPlaying);
    audio.addEventListener("pause", onStop);
    audio.addEventListener("ended", onStop);
    audio.addEventListener("waiting", onStop);
    audio.addEventListener("emptied", onStop);
    window.addEventListener("pagehide", onStop);
    return () => {
      window.clearInterval(timer);
      audio.removeEventListener("ended", onEnded);
      audio.removeEventListener("error", onError);
      audio.removeEventListener("playing", onPlaying);
      audio.removeEventListener("pause", onStop);
      audio.removeEventListener("ended", onStop);
      audio.removeEventListener("waiting", onStop);
      audio.removeEventListener("emptied", onStop);
      window.removeEventListener("pagehide", onStop);
      onStop();
      audio.pause();
    };
  }, [getAudio, next, fail]);

  const hasNext = !!nextInQueue(queue, track?.id);

  const value = useMemo(
    () => ({
      track,
      playingId: isPlaying ? track?.id ?? null : null,
      isPlaying, hasAudio, hasNext,
      play, syncPlayback, toggle, pause, resume, next, previous, stop, getAudio,
    }),
    [track, isPlaying, hasAudio, hasNext, play, syncPlayback, toggle, pause, resume, next, previous, stop, getAudio]
  );

  return <PlayerContext.Provider value={value}>{children}</PlayerContext.Provider>;
};

export const usePlayer = () => {
  const ctx = useContext(PlayerContext);
  if (!ctx) throw new Error("usePlayer must be used within PlayerProvider");
  return ctx;
};
