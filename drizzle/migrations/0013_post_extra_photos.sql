ALTER TABLE public.posts ADD COLUMN IF NOT EXISTS extra_images text[] NOT NULL DEFAULT '{}';
ALTER TABLE public.posts ADD CONSTRAINT posts_extra_images_max CHECK (cardinality(extra_images) <= 9);

CREATE OR REPLACE FUNCTION public.can_view_media_object(_name text)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  SELECT
       EXISTS (SELECT 1 FROM public.posts p WHERE p.user_id::text = split_part(_name,'/',1)
               AND (public.media_ref_matches(p.image_url, _name)
                    OR EXISTS (SELECT 1 FROM unnest(p.extra_images) AS x(url) WHERE public.media_ref_matches(x.url, _name))))
    OR EXISTS (SELECT 1 FROM public.stories WHERE user_id::text = split_part(_name,'/',1) AND public.media_ref_matches(media_url, _name))
    OR EXISTS (SELECT 1 FROM public.story_highlight_items WHERE user_id::text = split_part(_name,'/',1) AND public.media_ref_matches(media_url, _name))
    OR EXISTS (SELECT 1 FROM public.story_highlights WHERE user_id::text = split_part(_name,'/',1) AND public.media_ref_matches(cover_url, _name))
    OR EXISTS (SELECT 1 FROM public.tracks WHERE artist_id::text = split_part(_name,'/',1) AND (public.media_ref_matches(audio_url, _name) OR public.media_ref_matches(cover_url, _name)))
    OR EXISTS (SELECT 1 FROM public.videos WHERE artist_id::text = split_part(_name,'/',1) AND (public.media_ref_matches(video_url, _name) OR public.media_ref_matches(thumbnail_url, _name)))
    OR EXISTS (SELECT 1 FROM public.saved_lists WHERE owner_id::text = split_part(_name,'/',1) AND public.media_ref_matches(cover_url, _name))
    OR public.can_view_drop_media_object(_name)
    OR EXISTS (SELECT 1 FROM public.live_rooms WHERE host_id::text = split_part(_name,'/',1) AND public.media_ref_matches(cover_url, _name))
$function$;