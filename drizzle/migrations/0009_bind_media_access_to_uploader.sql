CREATE OR REPLACE FUNCTION public.can_view_media_object(_name text)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public
AS $$
  SELECT
       EXISTS (SELECT 1 FROM public.posts WHERE user_id::text = split_part(_name,'/',1) AND public.media_ref_matches(image_url, _name))
    OR EXISTS (SELECT 1 FROM public.stories WHERE user_id::text = split_part(_name,'/',1) AND public.media_ref_matches(media_url, _name))
    OR EXISTS (SELECT 1 FROM public.story_highlight_items WHERE user_id::text = split_part(_name,'/',1) AND public.media_ref_matches(media_url, _name))
    OR EXISTS (SELECT 1 FROM public.story_highlights WHERE user_id::text = split_part(_name,'/',1) AND public.media_ref_matches(cover_url, _name))
    OR EXISTS (SELECT 1 FROM public.tracks WHERE artist_id::text = split_part(_name,'/',1) AND (public.media_ref_matches(audio_url, _name) OR public.media_ref_matches(cover_url, _name)))
    OR EXISTS (SELECT 1 FROM public.videos WHERE artist_id::text = split_part(_name,'/',1) AND (public.media_ref_matches(video_url, _name) OR public.media_ref_matches(thumbnail_url, _name)))
    OR EXISTS (SELECT 1 FROM public.saved_lists WHERE owner_id::text = split_part(_name,'/',1) AND public.media_ref_matches(cover_url, _name))
    OR EXISTS (SELECT 1 FROM public.drops WHERE creator_id::text = split_part(_name,'/',1) AND (public.media_ref_matches(cover_url, _name) OR public.media_ref_matches(media_url, _name)))
    OR EXISTS (SELECT 1 FROM public.live_rooms WHERE host_id::text = split_part(_name,'/',1) AND public.media_ref_matches(cover_url, _name))
$$;