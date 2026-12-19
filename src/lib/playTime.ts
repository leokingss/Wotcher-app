/** Rules for timing how long a member really watches or listens. */

/** The backend accepts at most this many seconds in one report. */
export const MAX_PLAY_TIME_CHUNK = 120;
/** While something plays, its time is reported this often. */
export const PLAY_TIME_REPORT_MS = 15_000;
/** Shorter than this is not worth a report. */
export const MIN_PLAY_TIME_REPORT = 1;

export interface PlayClock {
  /** Playback started or resumed. */
  start: (nowMs: number) => void;
  /** Playback paused, stalled or ended. */
  stop: (nowMs: number) => void;
  /** Seconds played since the last take; the clock keeps running if it was. */
  take: (nowMs: number) => number;
  running: () => boolean;
}

/** Counts only time spent actually playing: pauses and waiting are left out. */
export const createPlayClock = (): PlayClock => {
  let startedAt: number | null = null;
  let pendingMs = 0;
  const settle = (nowMs: number) => {
    if (startedAt === null) return;
    pendingMs += Math.max(0, nowMs - startedAt);
    startedAt = nowMs;
  };
  return {
    start: (nowMs) => { if (startedAt === null) startedAt = nowMs; },
    stop: (nowMs) => { settle(nowMs); startedAt = null; },
    take: (nowMs) => {
      settle(nowMs);
      const seconds = Math.min(MAX_PLAY_TIME_CHUNK, pendingMs / 1000);
      pendingMs = 0;
      return Math.round(seconds * 10) / 10;
    },
    running: () => startedAt !== null,
  };
};
