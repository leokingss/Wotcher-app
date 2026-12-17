export type SongReaction = "like" | "dislike";
export const nextSongReaction = (current: SongReaction | null, selected: SongReaction): SongReaction | null => current === selected ? null : selected;
export const nextTop10Rank = (ranks: (number | null)[]): number | null => {
  const used = new Set(ranks.filter((r) => r !== null));
  for (let rank = 1; rank <= 10; rank++) if (!used.has(rank)) return rank;
  return null;
};
export const musicFilterRule = (filter: string) => filter === "singles" ? { releaseType: "single" as const, featured: false } : { releaseType: null, featured: filter === "featured" };
export const literalMusicSearch = (text: string) => text.trim().replace(/[\\%_]/g, "\\$&");
