CREATE TABLE public.feed_media_activity (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('watch', 'listen')),
  post_id uuid REFERENCES public.posts(id) ON DELETE CASCADE,
  track_id uuid REFERENCES public.tracks(id) ON DELETE CASCADE,
  video_id uuid REFERENCES public.videos(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT feed_media_activity_one_target CHECK (num_nonnulls(post_id, track_id, video_id) = 1),
  CONSTRAINT feed_media_activity_kind_target CHECK (
    (kind = 'listen' AND video_id IS NULL)
    OR (kind = 'watch' AND track_id IS NULL)
  )
);

CREATE INDEX feed_media_activity_user_created_idx ON public.feed_media_activity (user_id, created_at DESC);
CREATE INDEX feed_media_activity_post_idx ON public.feed_media_activity (post_id);
CREATE INDEX feed_media_activity_track_idx ON public.feed_media_activity (track_id);
CREATE INDEX feed_media_activity_video_idx ON public.feed_media_activity (video_id);

GRANT SELECT, INSERT, DELETE ON public.feed_media_activity TO authenticated;
GRANT ALL ON public.feed_media_activity TO service_role;

ALTER TABLE public.feed_media_activity ENABLE ROW LEVEL SECURITY;

CREATE POLICY "members read own feed media activity" ON public.feed_media_activity
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));

CREATE POLICY "members record visible feed media activity" ON public.feed_media_activity
  FOR INSERT TO authenticated WITH CHECK (
    user_id = (SELECT auth.uid())
    AND (
      (post_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.posts p WHERE p.id = post_id))
      OR (track_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.tracks t WHERE t.id = track_id))
      OR (video_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.videos v WHERE v.id = video_id))
    )
  );

CREATE POLICY "members delete own feed media activity" ON public.feed_media_activity
  FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()));

CREATE FUNCTION public.record_feed_media_activity(
  _kind text,
  _post_id uuid DEFAULT NULL,
  _track_id uuid DEFAULT NULL,
  _video_id uuid DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Sign in to record activity';
  END IF;

  IF _kind NOT IN ('watch', 'listen')
    OR num_nonnulls(_post_id, _track_id, _video_id) <> 1
    OR (_kind = 'listen' AND _video_id IS NOT NULL)
    OR (_kind = 'watch' AND _track_id IS NOT NULL) THEN
    RAISE EXCEPTION 'Invalid media activity';
  END IF;

  IF (_post_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.posts p WHERE p.id = _post_id))
    OR (_track_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.tracks t WHERE t.id = _track_id))
    OR (_video_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.videos v WHERE v.id = _video_id)) THEN
    RAISE EXCEPTION 'This content is not available';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.feed_media_activity a
    WHERE a.user_id = (SELECT auth.uid())
      AND a.kind = _kind
      AND a.post_id IS NOT DISTINCT FROM _post_id
      AND a.track_id IS NOT DISTINCT FROM _track_id
      AND a.video_id IS NOT DISTINCT FROM _video_id
      AND a.created_at > now() - interval '30 minutes'
  ) THEN
    RETURN;
  END IF;

  INSERT INTO public.feed_media_activity (user_id, kind, post_id, track_id, video_id)
  VALUES ((SELECT auth.uid()), _kind, _post_id, _track_id, _video_id);
END;
$$;

REVOKE ALL ON FUNCTION public.record_feed_media_activity(text, uuid, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_feed_media_activity(text, uuid, uuid, uuid) TO authenticated, service_role;

CREATE FUNCTION public.for_you_activity_signals()
RETURNS TABLE (author_id uuid, media_type text, signal text, signal_weight numeric)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
  WITH raw AS (
    SELECT p.user_id AS author_id, p.media_type,
      CASE WHEN pr.reaction = 'like' THEN 'like' ELSE 'dislike' END AS signal,
      CASE WHEN pr.reaction = 'like' THEN 5 ELSE -8 END::numeric AS signal_weight,
      pr.created_at AS occurred_at
    FROM (SELECT * FROM public.post_reactions WHERE user_id = (SELECT auth.uid()) ORDER BY created_at DESC LIMIT 100) pr
    JOIN public.posts p ON p.id = pr.post_id

    UNION ALL
    SELECT t.artist_id, 'audio', CASE WHEN tr.kind = 'like' THEN 'like' ELSE 'dislike' END,
      CASE WHEN tr.kind = 'like' THEN 5 ELSE -8 END::numeric, now()
    FROM (SELECT * FROM public.track_reactions WHERE user_id = (SELECT auth.uid()) LIMIT 100) tr
    JOIN public.tracks t ON t.id = tr.track_id

    UNION ALL
    SELECT p.user_id, p.media_type, 'comment', 9::numeric, c.created_at
    FROM (SELECT * FROM public.comments WHERE user_id = (SELECT auth.uid()) AND post_id IS NOT NULL ORDER BY created_at DESC LIMIT 100) c
    JOIN public.posts p ON p.id = c.post_id

    UNION ALL
    SELECT t.artist_id, 'audio', 'comment', 9::numeric, c.created_at
    FROM (SELECT * FROM public.comments WHERE user_id = (SELECT auth.uid()) AND track_id IS NOT NULL ORDER BY created_at DESC LIMIT 100) c
    JOIN public.tracks t ON t.id = c.track_id

    UNION ALL
    SELECT v.artist_id, 'video', 'comment', 9::numeric, c.created_at
    FROM (SELECT * FROM public.comments WHERE user_id = (SELECT auth.uid()) AND video_id IS NOT NULL ORDER BY created_at DESC LIMIT 100) c
    JOIN public.videos v ON v.id = c.video_id

    UNION ALL
    SELECT p.user_id, p.media_type, 'save', 12::numeric, si.added_at
    FROM (
      SELECT si.* FROM public.saved_items si
      JOIN public.saved_lists sl ON sl.id = si.list_id
      WHERE sl.owner_id = (SELECT auth.uid()) AND si.item_type = 'post'
      ORDER BY si.added_at DESC LIMIT 100
    ) si JOIN public.posts p ON p.id = si.item_id

    UNION ALL
    SELECT p.user_id, p.media_type, 'save', 12::numeric, si.added_at
    FROM (
      SELECT si.* FROM public.saved_items si
      JOIN public.saved_lists sl ON sl.id = si.list_id
      WHERE sl.owner_id = (SELECT auth.uid()) AND si.item_type = 'listing'
      ORDER BY si.added_at DESC LIMIT 100
    ) si
    JOIN public.listings l ON l.id = si.item_id
    JOIN public.posts p ON p.id = l.post_id

    UNION ALL
    SELECT t.artist_id, 'audio', 'save', 12::numeric, ts.created_at
    FROM (SELECT * FROM public.track_saves WHERE user_id = (SELECT auth.uid()) ORDER BY created_at DESC LIMIT 100) ts
    JOIN public.tracks t ON t.id = ts.track_id

    UNION ALL
    SELECT v.artist_id, 'video', 'save', 12::numeric, vs.created_at
    FROM (SELECT * FROM public.video_saves WHERE user_id = (SELECT auth.uid()) ORDER BY created_at DESC LIMIT 100) vs
    JOIN public.videos v ON v.id = vs.video_id

    UNION ALL
    SELECT p.user_id, p.media_type, a.kind,
      CASE WHEN a.kind = 'listen' THEN 6 ELSE 5 END::numeric, a.created_at
    FROM (SELECT * FROM public.feed_media_activity WHERE user_id = (SELECT auth.uid()) AND post_id IS NOT NULL ORDER BY created_at DESC LIMIT 100) a
    JOIN public.posts p ON p.id = a.post_id

    UNION ALL
    SELECT t.artist_id, 'audio', 'listen', 6::numeric, a.created_at
    FROM (SELECT * FROM public.feed_media_activity WHERE user_id = (SELECT auth.uid()) AND track_id IS NOT NULL ORDER BY created_at DESC LIMIT 100) a
    JOIN public.tracks t ON t.id = a.track_id

    UNION ALL
    SELECT v.artist_id, 'video', 'watch', 5::numeric, a.created_at
    FROM (SELECT * FROM public.feed_media_activity WHERE user_id = (SELECT auth.uid()) AND video_id IS NOT NULL ORDER BY created_at DESC LIMIT 100) a
    JOIN public.videos v ON v.id = a.video_id
  ), bounded AS (
    SELECT raw.*, row_number() OVER (PARTITION BY signal ORDER BY occurred_at DESC) AS signal_position
    FROM raw
  )
  SELECT bounded.author_id, bounded.media_type, bounded.signal,
    CASE
      WHEN bounded.signal = 'dislike' THEN GREATEST(sum(bounded.signal_weight), -24)
      ELSE LEAST(sum(bounded.signal_weight), 36)
    END AS signal_weight
  FROM bounded
  WHERE signal_position <= 200
  GROUP BY bounded.author_id, bounded.media_type, bounded.signal;
$$;

REVOKE ALL ON FUNCTION public.for_you_activity_signals() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.for_you_activity_signals() TO authenticated, service_role;

COMMENT ON TABLE public.feed_media_activity IS 'Private watch and listening events used only to personalize the owning member''s For You feed.';
COMMENT ON FUNCTION public.for_you_activity_signals() IS 'Returns only the calling member''s activity-derived author and media affinities; source content remains protected by its row policies.';