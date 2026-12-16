CREATE OR REPLACE FUNCTION public.media_ref_matches(_url text, _name text)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = ''
AS $$
  SELECT _url IS NOT NULL
     AND right(split_part(_url, '?', 1), length(_name) + 7) = '/media/' || _name
$$;

-- Runs with the caller's own access, so each table's row rules decide the answer.
CREATE OR REPLACE FUNCTION public.can_view_media_object(_name text)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public
AS $$
  SELECT
       EXISTS (SELECT 1 FROM public.posts WHERE public.media_ref_matches(image_url, _name))
    OR EXISTS (SELECT 1 FROM public.stories WHERE public.media_ref_matches(media_url, _name))
    OR EXISTS (SELECT 1 FROM public.story_highlight_items WHERE public.media_ref_matches(media_url, _name))
    OR EXISTS (SELECT 1 FROM public.story_highlights WHERE public.media_ref_matches(cover_url, _name))
    OR EXISTS (SELECT 1 FROM public.tracks WHERE public.media_ref_matches(audio_url, _name) OR public.media_ref_matches(cover_url, _name))
    OR EXISTS (SELECT 1 FROM public.videos WHERE public.media_ref_matches(video_url, _name) OR public.media_ref_matches(thumbnail_url, _name))
    OR EXISTS (SELECT 1 FROM public.messages WHERE public.media_ref_matches(story_ref->>'media_url', _name))
    OR EXISTS (SELECT 1 FROM public.notifications WHERE public.media_ref_matches(metadata->>'media_url', _name))
    OR EXISTS (SELECT 1 FROM public.saved_lists WHERE public.media_ref_matches(cover_url, _name))
    OR EXISTS (SELECT 1 FROM public.drops WHERE public.media_ref_matches(cover_url, _name) OR public.media_ref_matches(media_url, _name))
    OR EXISTS (SELECT 1 FROM public.live_rooms WHERE public.media_ref_matches(cover_url, _name))
$$;

GRANT EXECUTE ON FUNCTION public.media_ref_matches(text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.can_view_media_object(text) TO anon, authenticated;

DROP POLICY IF EXISTS "public read media" ON storage.objects;

CREATE POLICY "public read avatars" ON storage.objects
  FOR SELECT TO anon, authenticated
  USING (bucket_id = 'avatars');

CREATE POLICY "read media you may see" ON storage.objects
  FOR SELECT TO anon, authenticated
  USING (
    bucket_id = 'media'
    AND (
      (storage.foldername(name))[1] = (SELECT auth.uid())::text
      OR public.can_view_media_object(name)
    )
  );

GRANT SELECT (return_policy, fulfillment, location_id) ON public.listings TO anon, authenticated;