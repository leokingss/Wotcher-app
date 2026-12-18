-- One place for the number of guests beside the host in a Go Live Together broadcast.
CREATE FUNCTION public.live_together_max_guests()
RETURNS int LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$ SELECT 5 $$;
REVOKE ALL ON FUNCTION public.live_together_max_guests() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.live_together_max_guests() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.invite_to_broadcast(_room uuid, _user uuid)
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
  IF _seats >= public.live_together_max_guests() THEN RAISE EXCEPTION 'all seats are taken'; END IF;
  INSERT INTO public.live_room_guests (room_id, user_id, status) VALUES (_room, _user, 'invited')
  ON CONFLICT (room_id, user_id) DO UPDATE SET status = 'invited', updated_at = now();
  IF NOT EXISTS (SELECT 1 FROM public.notifications n
                 WHERE n.user_id = _user AND n.type = 'live_invite' AND n.metadata ->> 'room_id' = _room::text) THEN
    INSERT INTO public.notifications (user_id, actor_id, type, metadata)
    VALUES (_user, _me, 'live_invite', jsonb_build_object('room_id', _room, 'title', _r.title));
  END IF;
  RETURN 'invited';
END $$;

CREATE OR REPLACE FUNCTION public.respond_broadcast_invite(_room uuid, _accept boolean)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _me uuid := auth.uid(); _r public.live_rooms; _count int; _new text;
BEGIN
  IF _me IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;
  SELECT * INTO _r FROM public.live_rooms WHERE id = _room FOR UPDATE;
  IF NOT FOUND OR _r.kind <> 'broadcast' OR _r.status <> 'live' THEN RAISE EXCEPTION 'room is not live'; END IF;
  IF _accept THEN
    SELECT count(*) INTO _count FROM public.live_room_guests WHERE room_id = _room AND status = 'approved';
    IF _count >= public.live_together_max_guests() THEN RAISE EXCEPTION 'room is full'; END IF;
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

-- Waiting room: a member asks to come on camera and waits for the host.
CREATE FUNCTION public.request_broadcast_seat(_room uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _me uuid := auth.uid(); _r public.live_rooms; _existing text; _waiting int;
BEGIN
  IF _me IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;
  SELECT * INTO _r FROM public.live_rooms WHERE id = _room FOR UPDATE;
  IF NOT FOUND OR _r.kind <> 'broadcast' OR _r.status <> 'live' THEN RAISE EXCEPTION 'room is not live'; END IF;
  IF _r.host_id = _me THEN RAISE EXCEPTION 'you are the host'; END IF;
  IF EXISTS (SELECT 1 FROM public.blocks b
             WHERE (b.blocker_id = _r.host_id AND b.blocked_id = _me) OR (b.blocker_id = _me AND b.blocked_id = _r.host_id)) THEN
    RAISE EXCEPTION 'you cannot join this broadcast';
  END IF;
  SELECT status INTO _existing FROM public.live_room_guests WHERE room_id = _room AND user_id = _me;
  IF _existing = 'removed' THEN RAISE EXCEPTION 'the host removed you from this room'; END IF;
  IF _existing IN ('approved', 'invited', 'requested') THEN RETURN _existing; END IF;
  SELECT count(*) INTO _waiting FROM public.live_room_guests WHERE room_id = _room AND status = 'requested';
  IF _waiting >= 20 THEN RAISE EXCEPTION 'waiting room is full'; END IF;
  INSERT INTO public.live_room_guests (room_id, user_id, status) VALUES (_room, _me, 'requested')
  ON CONFLICT (room_id, user_id) DO UPDATE SET status = 'requested', updated_at = now();
  RETURN 'requested';
END $$;

CREATE FUNCTION public.respond_broadcast_request(_room uuid, _user uuid, _admit boolean)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _me uuid := auth.uid(); _r public.live_rooms; _seats int; _new text;
BEGIN
  IF _me IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;
  SELECT * INTO _r FROM public.live_rooms WHERE id = _room FOR UPDATE;
  IF NOT FOUND OR _r.kind <> 'broadcast' OR _r.status <> 'live' THEN RAISE EXCEPTION 'room is not live'; END IF;
  IF _r.host_id <> _me THEN RAISE EXCEPTION 'forbidden'; END IF;
  IF _admit THEN
    SELECT count(*) INTO _seats FROM public.live_room_guests WHERE room_id = _room AND status IN ('approved', 'invited');
    IF _seats >= public.live_together_max_guests() THEN RAISE EXCEPTION 'all seats are taken'; END IF;
    _new := 'approved';
  ELSE
    _new := 'declined';
  END IF;
  UPDATE public.live_room_guests SET status = _new, updated_at = now()
  WHERE room_id = _room AND user_id = _user AND status = 'requested';
  IF NOT FOUND THEN RAISE EXCEPTION 'request not found'; END IF;
  IF _admit THEN
    DELETE FROM public.live_room_viewers WHERE room_id = _room AND user_id = _user;
  END IF;
  RETURN _new;
END $$;

REVOKE ALL ON FUNCTION public.request_broadcast_seat(uuid), public.respond_broadcast_request(uuid, uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_broadcast_seat(uuid), public.respond_broadcast_request(uuid, uuid, boolean) TO authenticated, service_role;

-- In a broadcast the host can also remove someone who is only watching or chatting.
CREATE OR REPLACE FUNCTION public.remove_hangout_guest(_room uuid, _user uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT public.is_hangout_host(_room, auth.uid()) THEN RAISE EXCEPTION 'forbidden'; END IF;
  IF _user = auth.uid() THEN RAISE EXCEPTION 'you are the host'; END IF;
  IF EXISTS (SELECT 1 FROM public.live_rooms WHERE id = _room AND kind = 'broadcast') THEN
    INSERT INTO public.live_room_guests (room_id, user_id, status) VALUES (_room, _user, 'removed')
    ON CONFLICT (room_id, user_id) DO UPDATE SET status = 'removed', updated_at = now();
  ELSE
    UPDATE public.live_room_guests SET status = 'removed', updated_at = now()
    WHERE room_id = _room AND user_id = _user;
  END IF;
  DELETE FROM public.live_room_viewers WHERE room_id = _room AND user_id = _user;
END $$;

-- Audience chat: who may post in a broadcast. Other kinds of room keep their own rule.
CREATE FUNCTION public.can_post_live_chat(_room uuid, _kind text, _body text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT NOT EXISTS (
    SELECT 1 FROM public.live_rooms r
    WHERE r.id = _room AND r.kind = 'broadcast' AND NOT (
      r.status = 'live'
      AND _kind = 'chat'
      AND char_length(btrim(coalesce(_body, ''))) BETWEEN 1 AND 300
      AND NOT EXISTS (SELECT 1 FROM public.live_room_guests g
                      WHERE g.room_id = r.id AND g.user_id = auth.uid() AND g.status = 'removed')
      AND NOT EXISTS (SELECT 1 FROM public.blocks b
                      WHERE b.blocker_id = r.host_id AND b.blocked_id = auth.uid())
    )
  )
$$;
REVOKE ALL ON FUNCTION public.can_post_live_chat(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_post_live_chat(uuid, text, text) TO authenticated, service_role;

CREATE POLICY "broadcast chat only from members allowed in" ON public.live_chat
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (public.can_post_live_chat(room_id, kind, body));