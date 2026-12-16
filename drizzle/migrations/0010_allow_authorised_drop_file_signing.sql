CREATE OR REPLACE FUNCTION public.can_view_drop_media_object(_name text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.drops d JOIN public.profiles p ON p.id = d.creator_id
    WHERE d.creator_id::text = split_part(_name,'/',1)
      AND (public.media_ref_matches(d.cover_url, _name) OR public.media_ref_matches(d.media_url, _name))
      AND (NOT p.is_private OR p.id = auth.uid() OR EXISTS (
        SELECT 1 FROM public.follows f WHERE f.following_id = p.id AND f.follower_id = auth.uid() AND f.status = 'accepted'
      ))
      AND (
        d.creator_id = auth.uid() OR d.access = 'free' OR d.public_at <= now()
        OR (d.access = 'followers' AND EXISTS (
          SELECT 1 FROM public.follows f WHERE f.following_id = d.creator_id AND f.follower_id = auth.uid() AND f.status = 'accepted'
        ))
        OR EXISTS (SELECT 1 FROM public.drop_claims c WHERE c.drop_id = d.id AND c.user_id = auth.uid())
      )
  )
$$;
REVOKE ALL ON FUNCTION public.can_view_drop_media_object(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_view_drop_media_object(text) TO anon, authenticated;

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
    OR public.can_view_drop_media_object(_name)
    OR EXISTS (SELECT 1 FROM public.live_rooms WHERE host_id::text = split_part(_name,'/',1) AND public.media_ref_matches(cover_url, _name))
$$;