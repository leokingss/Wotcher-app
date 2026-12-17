import { useTrackSave } from "./useTrackSave";

/** A Top 10 rank and a library bookmark share one row, but are distinct states. */
export const useTop10Save = (trackId: string | number | null | undefined) => {
  const save = useTrackSave(trackId);
  return {
    saved: save.rank !== null, rank: save.rank, loading: save.loading, available: save.available,
    toggle: async (): Promise<{ ok: boolean; reason?: "full" | "auth" | "error"; rank?: number }> => {
      try {
        const result = await save.toggleTop10();
        return { ok: true, rank: result.rank ?? undefined };
      } catch (error: any) {
        return { ok: false, reason: error.message.includes("full") ? "full" : !save.available ? "auth" : "error" };
      }
    },
  };
};
