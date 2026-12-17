/** Rules for what the music player plays and what comes after it. */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** True when the id belongs to a song uploaded to the app's music library. */
export const isLibraryTrackId = (id: unknown): id is string =>
  typeof id === "string" && UUID_RE.test(id);

/** The song after `currentId` in the list being played, or null at the end. */
export const nextInQueue = <T extends { id: string | number }>(
  queue: T[],
  currentId: string | number | null | undefined,
): T | null => {
  const idx = queue.findIndex((t) => t.id === currentId);
  if (idx < 0 || idx >= queue.length - 1) return null;
  return queue[idx + 1];
};

/** Seconds into a song after which "previous" restarts it instead of going back. */
export const RESTART_AFTER_SECONDS = 3;

/**
 * What the previous button does: go back one song, or start the current one
 * again when it is the first in the list or has played for a few seconds.
 */
export const previousInQueue = <T extends { id: string | number }>(
  queue: T[],
  currentId: string | number | null | undefined,
  positionSeconds: number,
): T | "restart" => {
  const idx = queue.findIndex((t) => t.id === currentId);
  if (idx <= 0 || positionSeconds > RESTART_AFTER_SECONDS) return "restart";
  return queue[idx - 1];
};

/** "m:ss" for a position in seconds. */
export const formatClock = (seconds: number): string => {
  if (!Number.isFinite(seconds) || seconds <= 0) return "0:00";
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
};
