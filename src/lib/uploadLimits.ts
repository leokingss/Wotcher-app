// Largest files members can upload, by kind. The storage buckets enforce the same ceilings.

export const MAX_IMAGE_MB = 15;
export const MAX_VIDEO_MB = 80;
export const MAX_AUDIO_MB = 50;

const MB = 1024 * 1024;

/** A message to show when a file is too large or of an unsupported kind; null when it can be uploaded. */
export const uploadSizeError = (file: { name: string; type: string; size: number }): string | null => {
  const kind = file.type.startsWith("video/") ? "video" : file.type.startsWith("image/") ? "image" : file.type.startsWith("audio/") ? "audio" : null;
  if (!kind) return `${file.name} isn't a photo, video or song we can upload.`;
  const limit = kind === "video" ? MAX_VIDEO_MB : kind === "image" ? MAX_IMAGE_MB : MAX_AUDIO_MB;
  if (file.size > limit * MB) {
    const size = (file.size / MB).toFixed(0);
    const noun = kind === "video" ? "Videos" : kind === "image" ? "Photos" : "Songs";
    return `${file.name} is ${size} MB. ${noun} can be up to ${limit} MB.`;
  }
  return null;
};
