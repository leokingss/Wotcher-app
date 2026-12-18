import { signMediaDeep, signedQuery } from "@/lib/mediaUrl";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { FeaturedSong, PlaylistItem, VideoItem } from "@/data/mockProfile";

const FALLBACK_COVER = "https://images.unsplash.com/photo-1493225457124-a3eb161ffa5f?w=200&h=200&fit=crop";
const FALLBACK_THUMB = "https://images.unsplash.com/photo-1551632811-561732d1e306?w=400&h=300&fit=crop";

const formatDuration = (s: number | null) => {
  if (!s || s <= 0) return "0:00";
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${m}:${sec.toString().padStart(2, "0")}`;
};

export interface UserMedia {
  featuredSongs: FeaturedSong[];
  playlist: PlaylistItem[];
  videos: VideoItem[];
  loading: boolean;
  failed: boolean;
  refresh: () => void;
}

export const useUserMedia = (userId?: string | null, artistName?: string): UserMedia => {
  const [featuredSongs, setFeaturedSongs] = useState<FeaturedSong[]>([]);
  const [playlist, setPlaylist] = useState<PlaylistItem[]>([]);
  const [videos, setVideos] = useState<VideoItem[]>([]);
  const [loading, setLoading] = useState(!!userId);
  const [failed, setFailed] = useState(false);
  const [tick, setTick] = useState(0);
  const pinned = useQuery({
    queryKey: ["music-library", "featured-preview", userId, artistName], enabled: !!userId,
    queryFn: async () => {
      const { data, error } = await supabase.from("tracks").select("id,title,audio_url,cover_url").eq("artist_id", userId!).eq("is_featured", true).order("created_at", { ascending: false }).order("id").limit(2);
      if (error) throw error;
      return (await signMediaDeep(data ?? [])).map((track) => ({ id: track.id, title: track.title, artist: artistName || "Artist", cover: track.cover_url || FALLBACK_COVER, audioUrl: track.audio_url }));
    },
  });

  useEffect(() => {
    if (!userId) {
      setFeaturedSongs([]);
      setPlaylist([]);
      setVideos([]);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    (async () => {
      const [{ data: rawTracks, error: tracksError }, { data: rawVids, error: vidsError }] = await Promise.all([
        supabase
          .from("tracks")
          .select("id, title, audio_url, cover_url, duration_seconds, release_type, created_at")
          .eq("artist_id", userId)
          .order("created_at", { ascending: false }),
        supabase
          .from("videos")
          .select("id, title, video_url, thumbnail_url, duration_seconds, created_at")
          .eq("artist_id", userId)
          .order("created_at", { ascending: false }),
      ]);
      const tracks = await signMediaDeep(rawTracks ?? []);
      const vids = await signMediaDeep(rawVids ?? []);
      if (cancelled) return;
      setFailed(!!tracksError || !!vidsError);

      const name = artistName ?? "Artist";
      const mappedPlaylist: PlaylistItem[] = (tracks ?? []).map((t: any) => ({
        id: t.id,
        title: t.title,
        artist: name,
        duration: formatDuration(t.duration_seconds),
        cover: t.cover_url ?? FALLBACK_COVER,
        audioUrl: t.audio_url,
        likes: 0,
        comments: 0,
      }));
      const mappedFeatured: FeaturedSong[] = (tracks ?? [])
        .slice(0, 2)
        .map((t: any) => ({
          id: t.id,
          title: t.title,
          artist: name,
          cover: t.cover_url ?? FALLBACK_COVER,
          audioUrl: t.audio_url,
        }));
      const mappedVideos: VideoItem[] = (vids ?? []).map((v: any) => ({
        id: v.id,
        title: v.title,
        duration: formatDuration(v.duration_seconds),
        thumbnail: v.thumbnail_url ?? FALLBACK_THUMB,
        videoUrl: v.video_url,
        likes: 0,
        comments: 0,
        views: "0",
      }));

      setPlaylist(mappedPlaylist);
      setFeaturedSongs(mappedFeatured);
      setVideos(mappedVideos);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [userId, artistName, tick]);

  return { featuredSongs: pinned.data?.length ? pinned.data : featuredSongs, playlist, videos, loading, failed, refresh: () => setTick((t) => t + 1) };
};
