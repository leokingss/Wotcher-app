ALTER TABLE public.live_rooms ADD COLUMN auto_join boolean NOT NULL DEFAULT false;

CREATE TABLE public.live_room_guests (
  room_id uuid NOT NULL REFERENCES public.live_rooms(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status text NOT NULL CHECK (status IN ('requested','approved','declined','removed','left')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (room_id, user_id)
);
CREATE INDEX live_room_guests_user_idx ON public.live_room_guests (user_id);

GRANT SELECT ON public.live_room_guests TO authenticated;
GRANT ALL ON public.live_room_guests TO service_role;
ALTER TABLE public.live_room_guests ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.is_hangout_host(_room uuid, _user uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$ SELECT EXISTS (SELECT 1 FROM public.live_rooms WHERE id = _room AND host_id = _user) $$;

CREATE OR REPLACE FUNCTION public.is_hangout_participant(_room uuid, _user uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.live_rooms WHERE id = _room AND host_id = _user AND status = 'live')
      OR EXISTS (SELECT 1 FROM public.live_room_guests g JOIN public.live_rooms r ON r.id = g.room_id
                 WHERE g.room_id = _room AND g.user_id = _user AND g.status = 'approved' AND r.status = 'live')
$$;

CREATE POLICY "see own request, room guests, or as host" ON public.live_room_guests
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR status = 'approved' OR public.is_hangout_host(room_id, (SELECT auth.uid())));

CREATE TABLE public.live_room_signals (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  room_id uuid NOT NULL REFERENCES public.live_rooms(id) ON DELETE CASCADE,
  from_user uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  to_user uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('offer','answer','ice','state','bye')),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX live_room_signals_to_idx ON public.live_room_signals (to_user, room_id);
CREATE INDEX live_room_signals_room_idx ON public.live_room_signals (room_id);
CREATE INDEX live_room_signals_from_idx ON public.live_room_signals (from_user);

GRANT SELECT, INSERT, DELETE ON public.live_room_signals TO authenticated;
GRANT ALL ON public.live_room_signals TO service_role;
ALTER TABLE public.live_room_signals ENABLE ROW LEVEL SECURITY;

CREATE POLICY "read signals sent to me" ON public.live_room_signals
  FOR SELECT TO authenticated USING (to_user = (SELECT auth.uid()));
CREATE POLICY "room members signal each other" ON public.live_room_signals
  FOR INSERT TO authenticated
  WITH CHECK (
    from_user = (SELECT auth.uid())
    AND public.is_hangout_participant(room_id, (SELECT auth.uid()))
    AND public.is_hangout_participant(room_id, to_user)
  );
CREATE POLICY "clear my signals" ON public.live_room_signals
  FOR DELETE TO authenticated USING (to_user = (SELECT auth.uid()) OR from_user = (SELECT auth.uid()));

CREATE OR REPLACE FUNCTION public.request_hangout_seat(_room uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE _me uuid := auth.uid(); _r public.live_rooms; _existing text; _count int; _new text;
BEGIN
  IF _me IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;
  SELECT * INTO _r FROM public.live_rooms WHERE id = _room FOR UPDATE;
  IF NOT FOUND OR _r.kind <> 'together' OR _r.status <> 'live' THEN RAISE EXCEPTION 'room is not live'; END IF;
  IF _r.host_id = _me THEN RAISE EXCEPTION 'you are the host'; END IF;
  IF EXISTS (SELECT 1 FROM public.blocks WHERE blocker_id = _r.host_id AND blocked_id = _me) THEN
    RAISE EXCEPTION 'you cannot join this room';
  END IF;
  SELECT status INTO _existing FROM public.live_room_guests WHERE room_id = _room AND user_id = _me;
  IF _existing = 'removed' THEN RAISE EXCEPTION 'the host removed you from this room'; END IF;
  IF _existing = 'approved' THEN RETURN 'approved'; END IF;
  SELECT count(*) INTO _count FROM public.live_room_guests WHERE room_id = _room AND status = 'approved';
  IF _r.auto_join THEN
    IF _count >= 4 THEN RAISE EXCEPTION 'room is full'; END IF;
    _new := 'approved';
  ELSE
    _new := 'requested';
  END IF;
  INSERT INTO public.live_room_guests (room_id, user_id, status) VALUES (_room, _me, _new)
  ON CONFLICT (room_id, user_id) DO UPDATE SET status = EXCLUDED.status, updated_at = now();
  RETURN _new;
END $$;

CREATE OR REPLACE FUNCTION public.respond_hangout_request(_room uuid, _user uuid, _approve boolean)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE _r public.live_rooms; _count int; _new text;
BEGIN
  SELECT * INTO _r FROM public.live_rooms WHERE id = _room FOR UPDATE;
  IF NOT FOUND OR _r.host_id <> auth.uid() THEN RAISE EXCEPTION 'forbidden'; END IF;
  IF _approve THEN
    SELECT count(*) INTO _count FROM public.live_room_guests WHERE room_id = _room AND status = 'approved';
    IF _count >= 4 THEN RAISE EXCEPTION 'room is full'; END IF;
    _new := 'approved';
  ELSE
    _new := 'declined';
  END IF;
  UPDATE public.live_room_guests SET status = _new, updated_at = now()
  WHERE room_id = _room AND user_id = _user AND status = 'requested';
  IF NOT FOUND THEN RAISE EXCEPTION 'request not found'; END IF;
  RETURN _new;
END $$;

CREATE OR REPLACE FUNCTION public.remove_hangout_guest(_room uuid, _user uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF NOT public.is_hangout_host(_room, auth.uid()) THEN RAISE EXCEPTION 'forbidden'; END IF;
  UPDATE public.live_room_guests SET status = 'removed', updated_at = now()
  WHERE room_id = _room AND user_id = _user;
END $$;

CREATE OR REPLACE FUNCTION public.leave_hangout(_room uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  UPDATE public.live_room_guests SET status = 'left', updated_at = now()
  WHERE room_id = _room AND user_id = auth.uid() AND status IN ('requested','approved');
END $$;

CREATE OR REPLACE FUNCTION public.clear_ended_room_signals()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF NEW.status = 'ended' AND OLD.status <> 'ended' THEN
    DELETE FROM public.live_room_signals WHERE room_id = NEW.id;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_clear_ended_room_signals AFTER UPDATE OF status ON public.live_rooms
  FOR EACH ROW EXECUTE FUNCTION public.clear_ended_room_signals();

REVOKE ALL ON FUNCTION public.request_hangout_seat(uuid), public.respond_hangout_request(uuid, uuid, boolean),
  public.remove_hangout_guest(uuid, uuid), public.leave_hangout(uuid), public.clear_ended_room_signals() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_hangout_seat(uuid), public.respond_hangout_request(uuid, uuid, boolean),
  public.remove_hangout_guest(uuid, uuid), public.leave_hangout(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.clear_ended_room_signals() FROM authenticated;
REVOKE ALL ON FUNCTION public.is_hangout_host(uuid, uuid), public.is_hangout_participant(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_hangout_host(uuid, uuid), public.is_hangout_participant(uuid, uuid) TO authenticated;

ALTER PUBLICATION supabase_realtime ADD TABLE public.live_room_guests;
ALTER PUBLICATION supabase_realtime ADD TABLE public.live_room_signals;
ALTER PUBLICATION supabase_realtime ADD TABLE public.live_rooms;
ALTER PUBLICATION supabase_realtime ADD TABLE public.live_chat;