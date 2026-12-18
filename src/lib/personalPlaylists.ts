export const normalizePlaylistName = (name: string) => name.trim().replace(/\s+/g, " ");

export const isValidPlaylistName = (name: string) => {
  const length = normalizePlaylistName(name).length;
  return length >= 1 && length <= 60;
};
