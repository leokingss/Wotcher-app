DROP POLICY "Members manage their own music playlists" ON public.music_playlists;
CREATE POLICY "Members manage their own music playlists"
ON public.music_playlists FOR ALL TO authenticated
USING (user_id = (select auth.uid()))
WITH CHECK (user_id = (select auth.uid()));

DROP POLICY "Members read songs in their own playlists" ON public.music_playlist_tracks;
CREATE POLICY "Members read songs in their own playlists"
ON public.music_playlist_tracks FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.music_playlists p
    WHERE p.id = playlist_id AND p.user_id = (select auth.uid())
  )
  AND EXISTS (
    SELECT 1 FROM public.tracks t
    WHERE t.id = track_id
  )
);

DROP POLICY "Members add visible songs to their own playlists" ON public.music_playlist_tracks;
CREATE POLICY "Members add visible songs to their own playlists"
ON public.music_playlist_tracks FOR INSERT TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.music_playlists p
    WHERE p.id = playlist_id AND p.user_id = (select auth.uid())
  )
  AND EXISTS (
    SELECT 1 FROM public.tracks t
    WHERE t.id = track_id
  )
);

DROP POLICY "Members remove songs from their own playlists" ON public.music_playlist_tracks;
CREATE POLICY "Members remove songs from their own playlists"
ON public.music_playlist_tracks FOR DELETE TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.music_playlists p
    WHERE p.id = playlist_id AND p.user_id = (select auth.uid())
  )
);