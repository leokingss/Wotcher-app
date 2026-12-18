export interface ListeningPlaybackState {
  sync_playing: boolean;
  sync_position_seconds: number | string;
  sync_changed_at: string;
}

/** Where the host's song should be at this instant, even while this tab was away. */
export const listeningPosition = (
  state: Pick<ListeningPlaybackState, "sync_playing" | "sync_position_seconds" | "sync_changed_at">,
  now = Date.now(),
) => {
  const saved = Math.max(0, Number(state.sync_position_seconds) || 0);
  if (!state.sync_playing) return saved;
  const changed = new Date(state.sync_changed_at).getTime();
  if (!Number.isFinite(changed)) return saved;
  return saved + Math.max(0, now - changed) / 1000;
};

/** Small network differences are fine; larger ones are corrected to the host. */
export const needsListeningCorrection = (current: number, target: number) =>
  Math.abs(current - target) > 1.25;

export const LISTENING_REACTIONS = ["🔥", "❤️", "🤯", "🎯", "👏"] as const;
