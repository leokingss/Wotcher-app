CREATE TABLE public.music_playlists (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT music_playlists_name_valid CHECK (name = btrim(name) AND char_length(name) BETWEEN 1 AND 60)
);

CREATE UNIQUE INDEX music_playlists_user_name_unique ON public.music_playlists (user_id, lower(name));
CREATE INDEX music_playlists_user_created_idx ON public.music_playlists (user_id, created_at DESC);

CREATE TABLE public.music_playlist_tracks (
  playlist_id uuid NOT NULL REFERENCES public.music_playlists(id) ON DELETE CASCADE,
  track_id uuid NOT NULL REFERENCES public.tracks(id) ON DELETE CASCADE,
  added_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (playlist_id, track_id)
);

CREATE INDEX music_playlist_tracks_track_idx ON public.music_playlist_tracks (track_id);
CREATE INDEX music_playlist_tracks_playlist_added_idx ON public.music_playlist_tracks (playlist_id, added_at DESC, track_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.music_playlists TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.music_playlist_tracks TO authenticated;
GRANT ALL ON public.music_playlists TO service_role;
GRANT ALL ON public.music_playlist_tracks TO service_role;

ALTER TABLE public.music_playlists ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.music_playlist_tracks ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Members manage their own music playlists"
ON public.music_playlists FOR ALL TO authenticated
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Members read songs in their own playlists"
ON public.music_playlist_tracks FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.music_playlists p
    WHERE p.id = playlist_id AND p.user_id = auth.uid()
  )
  AND EXISTS (
    SELECT 1 FROM public.tracks t
    WHERE t.id = track_id
  )
);

CREATE POLICY "Members add visible songs to their own playlists"
ON public.music_playlist_tracks FOR INSERT TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.music_playlists p
    WHERE p.id = playlist_id AND p.user_id = auth.uid()
  )
  AND EXISTS (
    SELECT 1 FROM public.tracks t
    WHERE t.id = track_id
  )
);

CREATE POLICY "Members remove songs from their own playlists"
ON public.music_playlist_tracks FOR DELETE TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.music_playlists p
    WHERE p.id = playlist_id AND p.user_id = auth.uid()
  )
);