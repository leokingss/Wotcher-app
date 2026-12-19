-- ============ 1. Play time ============
ALTER TABLE public.feed_media_activity
  ADD COLUMN seconds_played numeric NOT NULL DEFAULT 0,
  ADD COLUMN media_seconds numeric;
ALTER TABLE public.feed_media_activity
  ADD CONSTRAINT feed_media_activity_seconds_range CHECK (seconds_played >= 0 AND seconds_played <= 14400),
  ADD CONSTRAINT feed_media_activity_media_seconds_range CHECK (media_seconds IS NULL OR (media_seconds > 0 AND media_seconds <= 86400));

GRANT UPDATE (seconds_played, media_seconds) ON public.feed_media_activity TO authenticated;

CREATE POLICY "members update own feed media activity" ON public.feed_media_activity
  FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

CREATE FUNCTION public.record_feed_media_progress(
  _kind text,
  _post_id uuid DEFAULT NULL,
  _track_id uuid DEFAULT NULL,
  _video_id uuid DEFAULT NULL,
  _seconds numeric DEFAULT 0,
  _media_seconds numeric DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE _me uuid := (SELECT auth.uid()); _row uuid; _len numeric;
BEGIN
  IF _me IS NULL THEN RAISE EXCEPTION 'Sign in to record activity'; END IF;
  IF _kind NOT IN ('watch', 'listen')
    OR num_nonnulls(_post_id, _track_id, _video_id) <> 1
    OR (_kind = 'listen' AND _video_id IS NOT NULL)
    OR (_kind = 'watch' AND _track_id IS NOT NULL)
    OR _seconds IS NULL OR _seconds < 0 OR _seconds > 120 THEN
    RAISE EXCEPTION 'Invalid media activity';
  END IF;
  IF (_post_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.posts p WHERE p.id = _post_id))
    OR (_track_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.tracks t WHERE t.id = _track_id))
    OR (_video_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.videos v WHERE v.id = _video_id)) THEN
    RAISE EXCEPTION 'This content is not available';
  END IF;
  _len := CASE WHEN _media_seconds > 0 AND _media_seconds <= 86400 THEN _media_seconds END;

  SELECT a.id INTO _row FROM public.feed_media_activity a
  WHERE a.user_id = _me AND a.kind = _kind
    AND a.post_id IS NOT DISTINCT FROM _post_id
    AND a.track_id IS NOT DISTINCT FROM _track_id
    AND a.video_id IS NOT DISTINCT FROM _video_id
    AND a.created_at > now() - interval '30 minutes'
  ORDER BY a.created_at DESC LIMIT 1;

  IF _row IS NOT NULL THEN
    UPDATE public.feed_media_activity
    SET seconds_played = LEAST(14400, seconds_played + _seconds),
        media_seconds = COALESCE(_len, media_seconds)
    WHERE id = _row;
  ELSE
    INSERT INTO public.feed_media_activity (user_id, kind, post_id, track_id, video_id, seconds_played, media_seconds)
    VALUES (_me, _kind, _post_id, _track_id, _video_id, _seconds, _len);
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.record_feed_media_progress(text, uuid, uuid, uuid, numeric, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_feed_media_progress(text, uuid, uuid, uuid, numeric, numeric) TO authenticated, service_role;

CREATE FUNCTION public.for_you_play_time()
RETURNS TABLE (author_id uuid, media_type text, kind text, seconds_played numeric, media_seconds numeric)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
  SELECT x.author_id, x.media_type, x.kind, x.seconds_played, x.media_seconds
  FROM (
    SELECT p.user_id AS author_id, p.media_type, a.kind, a.seconds_played, a.media_seconds, a.created_at
    FROM public.feed_media_activity a JOIN public.posts p ON p.id = a.post_id
    WHERE a.user_id = (SELECT auth.uid())
    UNION ALL
    SELECT t.artist_id, 'audio', a.kind, a.seconds_played, COALESCE(a.media_seconds, t.duration_seconds::numeric), a.created_at
    FROM public.feed_media_activity a JOIN public.tracks t ON t.id = a.track_id
    WHERE a.user_id = (SELECT auth.uid())
    UNION ALL
    SELECT v.artist_id, 'video', a.kind, a.seconds_played, COALESCE(a.media_seconds, v.duration_seconds::numeric), a.created_at
    FROM public.feed_media_activity a JOIN public.videos v ON v.id = a.video_id
    WHERE a.user_id = (SELECT auth.uid())
  ) x
  ORDER BY x.created_at DESC
  LIMIT 200;
$$;
REVOKE ALL ON FUNCTION public.for_you_play_time() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.for_you_play_time() TO authenticated, service_role;
COMMENT ON FUNCTION public.for_you_play_time() IS 'The calling member''s own recent watch and listen times; weights are decided in src/lib/forYouPersonalization.ts.';

-- Watch and listen weights now come from play time (for_you_play_time), so they leave this function.
CREATE OR REPLACE FUNCTION public.for_you_activity_signals()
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

-- ============ 2. Shared playlists ============
ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'playlist_invite';

CREATE TABLE public.music_playlist_members (
  playlist_id uuid NOT NULL REFERENCES public.music_playlists(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  added_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (playlist_id, user_id)
);
CREATE INDEX music_playlist_members_user_idx ON public.music_playlist_members (user_id, playlist_id);
GRANT SELECT ON public.music_playlist_members TO authenticated;
GRANT ALL ON public.music_playlist_members TO service_role;
ALTER TABLE public.music_playlist_members ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.music_playlist_tracks
  ADD COLUMN added_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL DEFAULT auth.uid();
UPDATE public.music_playlist_tracks t SET added_by = p.user_id
FROM public.music_playlists p WHERE p.id = t.playlist_id AND t.added_by IS NULL;
CREATE INDEX IF NOT EXISTS music_playlist_tracks_added_by_idx ON public.music_playlist_tracks (added_by);

ALTER TABLE public.live_rooms
  ADD COLUMN post_id uuid REFERENCES public.posts(id) ON DELETE SET NULL,
  ADD COLUMN playlist_id uuid REFERENCES public.music_playlists(id) ON DELETE SET NULL;
ALTER TABLE public.live_rooms
  ADD CONSTRAINT live_rooms_event_links_broadcast_only CHECK ((post_id IS NULL AND playlist_id IS NULL) OR kind = 'broadcast');
CREATE INDEX IF NOT EXISTS live_rooms_post_idx ON public.live_rooms (post_id) WHERE post_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS live_rooms_playlist_idx ON public.live_rooms (playlist_id) WHERE playlist_id IS NOT NULL;

-- Playlists the member owns or contributes to.
CREATE FUNCTION public.my_playlist_ids()
RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT id FROM public.music_playlists WHERE user_id = auth.uid()
  UNION
  SELECT playlist_id FROM public.music_playlist_members WHERE user_id = auth.uid()
$$;
REVOKE ALL ON FUNCTION public.my_playlist_ids() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_playlist_ids() TO authenticated, service_role;

-- Playlists linked to a broadcast that is live right now: everyone in the broadcast can see them.
CREATE FUNCTION public.live_playlist_ids()
RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT r.playlist_id FROM public.live_rooms r
  WHERE r.playlist_id IS NOT NULL AND r.kind = 'broadcast' AND r.status = 'live'
    AND NOT EXISTS (SELECT 1 FROM public.blocks b WHERE b.blocker_id = r.host_id AND b.blocked_id = auth.uid())
$$;
REVOKE ALL ON FUNCTION public.live_playlist_ids() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.live_playlist_ids() TO authenticated, service_role;

DROP POLICY "Members manage their own music playlists" ON public.music_playlists;
CREATE POLICY "Owners, contributors and live audiences read playlists" ON public.music_playlists
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR id IN (SELECT public.my_playlist_ids()) OR id IN (SELECT public.live_playlist_ids()));
CREATE POLICY "Members create their own playlists" ON public.music_playlists
  FOR INSERT TO authenticated WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY "Owners rename their playlists" ON public.music_playlists
  FOR UPDATE TO authenticated USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY "Owners delete their playlists" ON public.music_playlists
  FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()));

DROP POLICY "Members add visible songs to their own playlists" ON public.music_playlist_tracks;
DROP POLICY "Members read songs in their own playlists" ON public.music_playlist_tracks;
DROP POLICY "Members remove songs from their own playlists" ON public.music_playlist_tracks;
CREATE POLICY "Songs follow their playlist and the song's own privacy" ON public.music_playlist_tracks
  FOR SELECT TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.music_playlists p WHERE p.id = music_playlist_tracks.playlist_id)
    AND EXISTS (SELECT 1 FROM public.tracks t WHERE t.id = music_playlist_tracks.track_id)
  );
CREATE POLICY "Owners and contributors add songs they can see" ON public.music_playlist_tracks
  FOR INSERT TO authenticated
  WITH CHECK (
    playlist_id IN (SELECT public.my_playlist_ids())
    AND added_by = (SELECT auth.uid())
    AND EXISTS (SELECT 1 FROM public.tracks t WHERE t.id = music_playlist_tracks.track_id)
  );
CREATE POLICY "Owners remove any song, contributors their own" ON public.music_playlist_tracks
  FOR DELETE TO authenticated
  USING (
    playlist_id IN (SELECT public.my_playlist_ids())
    AND (
      added_by = (SELECT auth.uid())
      OR EXISTS (SELECT 1 FROM public.music_playlists p WHERE p.id = music_playlist_tracks.playlist_id AND p.user_id = (SELECT auth.uid()))
    )
  );

CREATE POLICY "Owners and contributors see who contributes" ON public.music_playlist_members
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR playlist_id IN (SELECT public.my_playlist_ids()));

CREATE FUNCTION public.add_playlist_contributor(_playlist uuid, _user uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE _me uuid := auth.uid(); _p public.music_playlists; _count int;
BEGIN
  IF _me IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;
  SELECT * INTO _p FROM public.music_playlists WHERE id = _playlist FOR UPDATE;
  IF NOT FOUND OR _p.user_id <> _me THEN RAISE EXCEPTION 'only the owner can add contributors'; END IF;
  IF _user = _me THEN RAISE EXCEPTION 'you own this playlist'; END IF;
  IF EXISTS (SELECT 1 FROM public.blocks b
             WHERE (b.blocker_id = _me AND b.blocked_id = _user) OR (b.blocker_id = _user AND b.blocked_id = _me))
     OR NOT EXISTS (SELECT 1 FROM public.follows f WHERE f.status = 'accepted'
             AND ((f.follower_id = _me AND f.following_id = _user) OR (f.follower_id = _user AND f.following_id = _me))) THEN
    RAISE EXCEPTION 'only friends can be added';
  END IF;
  IF EXISTS (SELECT 1 FROM public.music_playlist_members WHERE playlist_id = _playlist AND user_id = _user) THEN RETURN; END IF;
  SELECT count(*) INTO _count FROM public.music_playlist_members WHERE playlist_id = _playlist;
  IF _count >= 20 THEN RAISE EXCEPTION 'playlist has the most contributors allowed'; END IF;
  INSERT INTO public.music_playlist_members (playlist_id, user_id) VALUES (_playlist, _user);
  IF NOT EXISTS (SELECT 1 FROM public.notifications n
                 WHERE n.user_id = _user AND n.type = 'playlist_invite' AND n.metadata ->> 'playlist_id' = _playlist::text) THEN
    INSERT INTO public.notifications (user_id, actor_id, type, metadata)
    VALUES (_user, _me, 'playlist_invite', jsonb_build_object('playlist_id', _playlist, 'name', _p.name));
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.add_playlist_contributor(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.add_playlist_contributor(uuid, uuid) TO authenticated, service_role;

-- The owner removes a contributor, or a contributor leaves. Their songs stay in the playlist.
CREATE FUNCTION public.remove_playlist_contributor(_playlist uuid, _user uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE _me uuid := auth.uid();
BEGIN
  IF _me IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;
  IF _user <> _me AND NOT EXISTS (SELECT 1 FROM public.music_playlists WHERE id = _playlist AND user_id = _me) THEN
    RAISE EXCEPTION 'only the owner can remove contributors';
  END IF;
  DELETE FROM public.music_playlist_members WHERE playlist_id = _playlist AND user_id = _user;
  UPDATE public.live_rooms SET playlist_id = NULL, sync_playing = false, sync_revision = sync_revision + 1
  WHERE playlist_id = _playlist AND host_id = _user;
END $$;
REVOKE ALL ON FUNCTION public.remove_playlist_contributor(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.remove_playlist_contributor(uuid, uuid) TO authenticated, service_role;

-- ============ 3. Live events ============
DROP POLICY "Hosts insert valid real rooms" ON public.live_rooms;
CREATE POLICY "Hosts insert valid real rooms" ON public.live_rooms
  FOR INSERT TO authenticated WITH CHECK (
    (SELECT auth.uid()) = host_id
    AND (
      (kind = ANY (ARRAY['sync', 'together', 'broadcast']) AND listing_id IS NULL)
      OR (kind = 'auction' AND EXISTS (
        SELECT 1 FROM public.listings l
        WHERE l.id = live_rooms.listing_id AND l.seller_id = (SELECT auth.uid())
          AND l.type = 'auction' AND l.status = 'active' AND (l.ends_at IS NULL OR l.ends_at > now())))
    )
    AND (post_id IS NULL OR EXISTS (SELECT 1 FROM public.posts p WHERE p.id = live_rooms.post_id AND p.user_id = (SELECT auth.uid())))
    AND (playlist_id IS NULL OR playlist_id IN (SELECT public.my_playlist_ids()))
  );

DROP POLICY "Only hosts update valid real rooms" ON public.live_rooms;
CREATE POLICY "Only hosts update valid real rooms" ON public.live_rooms
  FOR UPDATE TO authenticated USING ((SELECT auth.uid()) = host_id)
  WITH CHECK (
    (SELECT auth.uid()) = host_id
    AND (
      (kind = ANY (ARRAY['sync', 'together', 'broadcast']) AND listing_id IS NULL)
      OR (kind = 'auction' AND EXISTS (
        SELECT 1 FROM public.listings l
        WHERE l.id = live_rooms.listing_id AND l.seller_id = (SELECT auth.uid()) AND l.type = 'auction'))
    )
    AND (post_id IS NULL OR EXISTS (SELECT 1 FROM public.posts p WHERE p.id = live_rooms.post_id AND p.user_id = (SELECT auth.uid())))
    AND (playlist_id IS NULL OR playlist_id IN (SELECT public.my_playlist_ids()))
  );

CREATE TABLE public.live_room_items (
  room_id uuid NOT NULL REFERENCES public.live_rooms(id) ON DELETE CASCADE,
  listing_id uuid NOT NULL REFERENCES public.listings(id) ON DELETE CASCADE,
  position integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (room_id, listing_id)
);
CREATE INDEX live_room_items_listing_idx ON public.live_room_items (listing_id);
GRANT SELECT, INSERT, DELETE ON public.live_room_items TO authenticated;
GRANT ALL ON public.live_room_items TO service_role;
ALTER TABLE public.live_room_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Event items follow the broadcast" ON public.live_room_items
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.live_rooms r WHERE r.id = live_room_items.room_id));
CREATE POLICY "Hosts feature their own active items" ON public.live_room_items
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.live_rooms r
            WHERE r.id = live_room_items.room_id AND r.host_id = (SELECT auth.uid())
              AND r.kind = 'broadcast' AND r.status IN ('scheduled', 'live'))
    AND EXISTS (SELECT 1 FROM public.listings l
                WHERE l.id = live_room_items.listing_id AND l.seller_id = (SELECT auth.uid()) AND l.status = 'active')
  );
CREATE POLICY "Hosts remove featured items" ON public.live_room_items
  FOR DELETE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.live_rooms r WHERE r.id = live_room_items.room_id AND r.host_id = (SELECT auth.uid())));

CREATE FUNCTION public.limit_live_room_items()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  PERFORM 1 FROM public.live_rooms WHERE id = NEW.room_id FOR UPDATE;
  IF (SELECT count(*) FROM public.live_room_items WHERE room_id = NEW.room_id) >= 12 THEN
    RAISE EXCEPTION 'an event can feature at most 12 items';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.limit_live_room_items() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER limit_live_room_items BEFORE INSERT ON public.live_room_items
  FOR EACH ROW EXECUTE FUNCTION public.limit_live_room_items();

-- The host of a broadcast can play a song from its linked playlist for everyone.
CREATE OR REPLACE FUNCTION public.set_listening_playback(_room uuid, _track_id uuid, _playing boolean, _position numeric)
 RETURNS live_rooms
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _me uuid := auth.uid(); _r public.live_rooms;
BEGIN
  IF _me IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;
  IF _position IS NULL OR _position < 0 OR _position > 86400 THEN RAISE EXCEPTION 'invalid playback position'; END IF;
  SELECT * INTO _r FROM public.live_rooms WHERE id = _room FOR UPDATE;
  IF NOT FOUND OR _r.kind NOT IN ('sync', 'broadcast') OR _r.status <> 'live' THEN RAISE EXCEPTION 'listening room is not live'; END IF;
  IF _r.host_id <> _me THEN RAISE EXCEPTION 'only the host controls playback'; END IF;
  IF _r.kind = 'broadcast' AND NOT EXISTS (
    SELECT 1 FROM public.music_playlist_tracks pt WHERE pt.playlist_id = _r.playlist_id AND pt.track_id = _track_id
  ) THEN RAISE EXCEPTION 'song is not in the linked playlist'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.tracks t
    WHERE t.id = _track_id
      AND (t.artist_id = _me OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = t.artist_id AND NOT p.is_private) OR t.artist_id IN (SELECT public.my_accepted_following()))
      AND (t.audience_circle IS NULL OR t.artist_id = _me OR public.is_in_circle(t.artist_id, _me, t.audience_circle))
  ) THEN RAISE EXCEPTION 'song not found or not shared with you'; END IF;
  UPDATE public.live_rooms SET
    sync_track_id = _track_id,
    sync_playing = _playing,
    sync_position_seconds = _position,
    sync_changed_at = now(),
    sync_revision = sync_revision + 1,
    updated_at = now()
  WHERE id = _room RETURNING * INTO _r;
  RETURN _r;
END $function$;

COMMENT ON TABLE public.live_room_items IS 'Items a host features in a live event; each item keeps its own visibility rules.';
COMMENT ON TABLE public.music_playlist_members IS 'Contributors the owner allowed on a playlist; changed only through add_playlist_contributor and remove_playlist_contributor.';
