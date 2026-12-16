CREATE POLICY "stories also respect profile privacy" ON public.stories AS RESTRICTIVE
FOR SELECT TO anon, authenticated USING (
 user_id = (select auth.uid())
 OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = stories.user_id AND NOT p.is_private)
 OR user_id IN (SELECT public.my_accepted_following())
);
DROP POLICY IF EXISTS "artist profiles readable by all" ON public.artist_profiles;
CREATE POLICY "artist details readable when profile is visible" ON public.artist_profiles
FOR SELECT TO anon, authenticated USING (
 user_id = (select auth.uid())
 OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = artist_profiles.user_id AND NOT p.is_private)
 OR user_id IN (SELECT public.my_accepted_following())
);