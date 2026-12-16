import { supabase } from "@/integrations/supabase/client";
import { signMediaDeep } from "@/lib/mediaUrl";

/**
 * Playable address of an uploaded song, or null when the song is gone or the
 * viewer may not hear it (the row policies decide).
 */
export const fetchTrackAudio = async (trackId: string): Promise<string | null> => {
  const { data, error } = await supabase
    .from("tracks")
    .select("audio_url")
    .eq("id", trackId)
    .maybeSingle();
  if (error || !data?.audio_url) return null;
  return signMediaDeep(data.audio_url);
};
