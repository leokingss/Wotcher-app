ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'live_invite';

ALTER TABLE public.live_rooms DROP CONSTRAINT live_rooms_kind_check;
ALTER TABLE public.live_rooms ADD CONSTRAINT live_rooms_kind_check
  CHECK (kind = ANY (ARRAY['auction'::text, 'sync'::text, 'together'::text, 'broadcast'::text]));

ALTER TABLE public.live_room_guests DROP CONSTRAINT live_room_guests_status_check;
ALTER TABLE public.live_room_guests ADD CONSTRAINT live_room_guests_status_check
  CHECK (status = ANY (ARRAY['requested'::text, 'approved'::text, 'declined'::text, 'removed'::text, 'left'::text, 'invited'::text]));

CREATE TABLE public.live_room_viewers (
  room_id uuid NOT NULL REFERENCES public.live_rooms(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  joined_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (room_id, user_id)
);
CREATE INDEX live_room_viewers_user_id_idx ON public.live_room_viewers (user_id);
GRANT SELECT ON public.live_room_viewers TO authenticated;
GRANT ALL ON public.live_room_viewers TO service_role;
ALTER TABLE public.live_room_viewers ENABLE ROW LEVEL SECURITY;
CREATE POLICY "members see their own watching entry" ON public.live_room_viewers
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));

-- Where a member sits in a live room: on camera, watching, or not in it.
CREATE FUNCTION public.live_room_seat(_room uuid, _user uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT CASE
    WHEN r.host_id = _user THEN 'camera'
    WHEN EXISTS (SELECT 1 FROM public.live_room_guests g
                 WHERE g.room_id = r.id AND g.user_id = _user AND g.status = 'approved') THEN 'camera'
    WHEN r.kind = 'broadcast' AND EXISTS (SELECT 1 FROM public.live_room_viewers v
                 WHERE v.room_id = r.id AND v.user_id = _user
                   AND v.last_seen_at > now() - interval '90 seconds') THEN 'viewer'
  END
  FROM public.live_rooms r WHERE r.id = _room AND r.status = 'live'
$$;
REVOKE ALL ON FUNCTION public.live_room_seat(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.live_room_seat(uuid, uuid) TO service_role;

CREATE FUNCTION public.can_signal_in_room(_room uuid, _to uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT coalesce(
    auth.uid() IS NOT NULL AND _to <> auth.uid() AND (
      (public.live_room_seat(_room, auth.uid()) = 'camera' AND public.live_room_seat(_room, _to) IN ('camera', 'viewer'))
      OR (public.live_room_seat(_room, auth.uid()) = 'viewer' AND public.live_room_seat(_room, _to) = 'camera')
    ), false)
$$;
REVOKE ALL ON FUNCTION public.can_signal_in_room(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_signal_in_room(uuid, uuid) TO authenticated, service_role;

DROP POLICY "room members signal each other" ON public.live_room_signals;
CREATE POLICY "room members signal each other" ON public.live_room_signals
  FOR INSERT TO authenticated
  WITH CHECK (from_user = (SELECT auth.uid()) AND public.can_signal_in_room(room_id, to_user));

DROP POLICY "Hosts insert valid real rooms" ON public.live_rooms;
CREATE POLICY "Hosts insert valid real rooms" ON public.live_rooms
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = host_id AND (
    (kind = ANY (ARRAY['sync'::text, 'together'::text, 'broadcast'::text]) AND listing_id IS NULL)
    OR (kind = 'auction' AND EXISTS (SELECT 1 FROM public.listings l
        WHERE l.id = live_rooms.listing_id AND l.seller_id = (SELECT auth.uid()) AND l.type = 'auction'::listing_type
          AND l.status = 'active'::listing_status AND (l.ends_at IS NULL OR l.ends_at > now())))));

DROP POLICY "Only hosts update valid real rooms" ON public.live_rooms;
CREATE POLICY "Only hosts update valid real rooms" ON public.live_rooms
  FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = host_id)
  WITH CHECK ((SELECT auth.uid()) = host_id AND (
    (kind = ANY (ARRAY['sync'::text, 'together'::text, 'broadcast'::text]) AND listing_id IS NULL)
    OR (kind = 'auction' AND EXISTS (SELECT 1 FROM public.listings l
        WHERE l.id = live_rooms.listing_id AND l.seller_id = (SELECT auth.uid()) AND l.type = 'auction'::listing_type))));

CREATE FUNCTION public.invite_to_broadcast(_room uuid, _user uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _me uuid := auth.uid(); _r public.live_rooms; _existing text; _seats int;
BEGIN
  IF _me IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;
  SELECT * INTO _r FROM public.live_rooms WHERE id = _room FOR UPDATE;
  IF NOT FOUND OR _r.kind <> 'broadcast' OR _r.status <> 'live' THEN RAISE EXCEPTION 'room is not live'; END IF;
  IF _r.host_id <> _me THEN RAISE EXCEPTION 'forbidden'; END IF;
  IF _user = _me THEN RAISE EXCEPTION 'you are the host'; END IF;
  IF EXISTS (SELECT 1 FROM public.blocks b
             WHERE (b.blocker_id = _me AND b.blocked_id = _user) OR (b.blocker_id = _user AND b.blocked_id = _me))
     OR NOT EXISTS (SELECT 1 FROM public.follows f WHERE f.status = 'accepted'
             AND ((f.follower_id = _me AND f.following_id = _user) OR (f.follower_id = _user AND f.following_id = _me))) THEN
    RAISE EXCEPTION 'only friends can be invited';
  END IF;
  SELECT status INTO _existing FROM public.live_room_guests WHERE room_id = _room AND user_id = _user;
  IF _existing IN ('approved', 'invited') THEN RETURN _existing; END IF;
  SELECT count(*) INTO _seats FROM public.live_room_guests WHERE room_id = _room AND status IN ('approved', 'invited');
  IF _seats >= 3 THEN RAISE EXCEPTION 'all seats are taken'; END IF;
  INSERT INTO public.live_room_guests (room_id, user_id, status) VALUES (_room, _user, 'invited')
  ON CONFLICT (room_id, user_id) DO UPDATE SET status = 'invited', updated_at = now();
  IF NOT EXISTS (SELECT 1 FROM public.notifications n
                 WHERE n.user_id = _user AND n.type = 'live_invite' AND n.metadata ->> 'room_id' = _room::text) THEN
    INSERT INTO public.notifications (user_id, actor_id, type, metadata)
    VALUES (_user, _me, 'live_invite', jsonb_build_object('room_id', _room, 'title', _r.title));
  END IF;
  RETURN 'invited';
END $$;

CREATE FUNCTION public.cancel_broadcast_invite(_room uuid, _user uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT public.is_hangout_host(_room, auth.uid()) THEN RAISE EXCEPTION 'forbidden'; END IF;
  UPDATE public.live_room_guests SET status = 'left', updated_at = now()
  WHERE room_id = _room AND user_id = _user AND status = 'invited';
END $$;

CREATE FUNCTION public.respond_broadcast_invite(_room uuid, _accept boolean)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _me uuid := auth.uid(); _r public.live_rooms; _count int; _new text;
BEGIN
  IF _me IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;
  SELECT * INTO _r FROM public.live_rooms WHERE id = _room FOR UPDATE;
  IF NOT FOUND OR _r.kind <> 'broadcast' OR _r.status <> 'live' THEN RAISE EXCEPTION 'room is not live'; END IF;
  IF _accept THEN
    SELECT count(*) INTO _count FROM public.live_room_guests WHERE room_id = _room AND status = 'approved';
    IF _count >= 3 THEN RAISE EXCEPTION 'room is full'; END IF;
    _new := 'approved';
  ELSE
    _new := 'declined';
  END IF;
  UPDATE public.live_room_guests SET status = _new, updated_at = now()
  WHERE room_id = _room AND user_id = _me AND status = 'invited';
  IF NOT FOUND THEN RAISE EXCEPTION 'invitation not found'; END IF;
  IF _accept THEN
    DELETE FROM public.live_room_viewers WHERE room_id = _room AND user_id = _me;
  END IF;
  RETURN _new;
END $$;

CREATE FUNCTION public.watch_broadcast(_room uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _me uuid := auth.uid(); _r public.live_rooms; _existing text; _count int;
BEGIN
  IF _me IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;
  SELECT * INTO _r FROM public.live_rooms WHERE id = _room;
  IF NOT FOUND OR _r.kind <> 'broadcast' OR _r.status <> 'live' THEN RAISE EXCEPTION 'room is not live'; END IF;
  IF _r.host_id = _me THEN RETURN 'camera'; END IF;
  IF EXISTS (SELECT 1 FROM public.blocks WHERE blocker_id = _r.host_id AND blocked_id = _me) THEN
    RAISE EXCEPTION 'you cannot watch this broadcast';
  END IF;
  SELECT status INTO _existing FROM public.live_room_guests WHERE room_id = _room AND user_id = _me;
  IF _existing = 'removed' THEN RAISE EXCEPTION 'the host removed you from this room'; END IF;
  IF _existing = 'approved' THEN
    DELETE FROM public.live_room_viewers WHERE room_id = _room AND user_id = _me;
    RETURN 'camera';
  END IF;
  UPDATE public.live_room_viewers SET last_seen_at = now()
  WHERE room_id = _room AND user_id = _me AND last_seen_at > now() - interval '90 seconds';
  IF FOUND THEN RETURN 'watching'; END IF;
  PERFORM 1 FROM public.live_rooms WHERE id = _room FOR UPDATE;
  DELETE FROM public.live_room_viewers WHERE room_id = _room AND last_seen_at <= now() - interval '90 seconds';
  SELECT count(*) INTO _count FROM public.live_room_viewers WHERE room_id = _room;
  IF _count >= 8 THEN RAISE EXCEPTION 'audience is full'; END IF;
  INSERT INTO public.live_room_viewers (room_id, user_id) VALUES (_room, _me)
  ON CONFLICT (room_id, user_id) DO UPDATE SET last_seen_at = now();
  RETURN 'watching';
END $$;

CREATE FUNCTION public.stop_watching_broadcast(_room uuid)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path TO 'public' AS $$
  DELETE FROM public.live_room_viewers WHERE room_id = _room AND user_id = auth.uid()
$$;

REVOKE ALL ON FUNCTION public.invite_to_broadcast(uuid, uuid), public.cancel_broadcast_invite(uuid, uuid),
  public.respond_broadcast_invite(uuid, boolean), public.watch_broadcast(uuid), public.stop_watching_broadcast(uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.invite_to_broadcast(uuid, uuid), public.cancel_broadcast_invite(uuid, uuid),
  public.respond_broadcast_invite(uuid, boolean), public.watch_broadcast(uuid), public.stop_watching_broadcast(uuid)
  TO authenticated, service_role;

-- A removed guest also stops watching.
CREATE OR REPLACE FUNCTION public.remove_hangout_guest(_room uuid, _user uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT public.is_hangout_host(_room, auth.uid()) THEN RAISE EXCEPTION 'forbidden'; END IF;
  UPDATE public.live_room_guests SET status = 'removed', updated_at = now()
  WHERE room_id = _room AND user_id = _user;
  DELETE FROM public.live_room_viewers WHERE room_id = _room AND user_id = _user;
END $$;

CREATE OR REPLACE FUNCTION public.clear_ended_room_signals()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NEW.status = 'ended' AND OLD.status <> 'ended' THEN
    DELETE FROM public.live_room_signals WHERE room_id = NEW.id;
    DELETE FROM public.live_room_viewers WHERE room_id = NEW.id;
  END IF;
  RETURN NEW;
END $$;