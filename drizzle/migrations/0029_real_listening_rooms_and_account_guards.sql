ALTER TABLE public.live_rooms
  ADD COLUMN sync_track_id uuid REFERENCES public.tracks(id) ON DELETE SET NULL,
  ADD COLUMN sync_playing boolean NOT NULL DEFAULT false,
  ADD COLUMN sync_position_seconds numeric NOT NULL DEFAULT 0 CHECK (sync_position_seconds >= 0),
  ADD COLUMN sync_changed_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN sync_revision integer NOT NULL DEFAULT 0;

CREATE INDEX live_rooms_sync_track_id_idx ON public.live_rooms (sync_track_id);

CREATE TABLE public.listening_reactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES public.live_rooms(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  emoji text NOT NULL CHECK (char_length(emoji) BETWEEN 1 AND 16),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX listening_reactions_room_created_idx ON public.listening_reactions (room_id, created_at DESC);
CREATE INDEX listening_reactions_user_id_idx ON public.listening_reactions (user_id);
GRANT SELECT, INSERT ON public.listening_reactions TO authenticated;
GRANT ALL ON public.listening_reactions TO service_role;
ALTER TABLE public.listening_reactions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Open listening room reactions are readable" ON public.listening_reactions
  FOR SELECT TO authenticated USING (public.is_hangout_open(room_id));
CREATE POLICY "Listening members add their own reactions" ON public.listening_reactions
  FOR INSERT TO authenticated WITH CHECK (
    user_id = auth.uid() AND public.is_hangout_participant(room_id, auth.uid())
  );
ALTER PUBLICATION supabase_realtime ADD TABLE public.listening_reactions;

CREATE OR REPLACE FUNCTION public.is_hangout_host(_room uuid, _user uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT (
    auth.jwt() ->> 'role' = 'service_role' OR auth.uid() = _user
  ) AND EXISTS (
    SELECT 1 FROM public.live_rooms WHERE id = _room AND host_id = _user
  );
$$;

CREATE OR REPLACE FUNCTION public.is_hangout_participant(_room uuid, _user uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT (
    auth.jwt() ->> 'role' = 'service_role' OR auth.uid() = _user
  ) AND (
    EXISTS (SELECT 1 FROM public.live_rooms WHERE id = _room AND host_id = _user AND status = 'live')
    OR EXISTS (
      SELECT 1 FROM public.live_room_guests g
      JOIN public.live_rooms r ON r.id = g.room_id
      WHERE g.room_id = _room AND g.user_id = _user AND g.status = 'approved' AND r.status = 'live'
    )
  );
$$;

CREATE OR REPLACE FUNCTION public.request_hangout_seat(_room uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _me uuid := auth.uid(); _r public.live_rooms; _existing text; _count int; _new text;
BEGIN
  IF _me IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;
  SELECT * INTO _r FROM public.live_rooms WHERE id = _room FOR UPDATE;
  IF NOT FOUND OR _r.kind NOT IN ('together', 'sync') OR _r.status <> 'live' THEN RAISE EXCEPTION 'room is not live'; END IF;
  IF _r.host_id = _me THEN RAISE EXCEPTION 'you are the host'; END IF;
  IF EXISTS (SELECT 1 FROM public.blocks WHERE blocker_id = _r.host_id AND blocked_id = _me) THEN
    RAISE EXCEPTION 'you cannot join this room';
  END IF;
  SELECT status INTO _existing FROM public.live_room_guests WHERE room_id = _room AND user_id = _me;
  IF _existing = 'removed' THEN RAISE EXCEPTION 'the host removed you from this room'; END IF;
  IF _existing = 'approved' THEN RETURN 'approved'; END IF;
  SELECT count(*) INTO _count FROM public.live_room_guests WHERE room_id = _room AND status = 'approved';
  IF _r.auto_join THEN
    IF _r.kind = 'together' AND _count >= 4 THEN RAISE EXCEPTION 'room is full'; END IF;
    _new := 'approved';
  ELSE
    _new := 'requested';
  END IF;
  INSERT INTO public.live_room_guests (room_id, user_id, status) VALUES (_room, _me, _new)
  ON CONFLICT (room_id, user_id) DO UPDATE SET status = EXCLUDED.status, updated_at = now();
  RETURN _new;
END $$;

CREATE OR REPLACE FUNCTION public.respond_hangout_request(_room uuid, _user uuid, _approve boolean)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _r public.live_rooms; _count int; _new text;
BEGIN
  SELECT * INTO _r FROM public.live_rooms WHERE id = _room FOR UPDATE;
  IF NOT FOUND OR _r.host_id <> auth.uid() OR _r.kind NOT IN ('together', 'sync') THEN RAISE EXCEPTION 'forbidden'; END IF;
  IF _approve THEN
    SELECT count(*) INTO _count FROM public.live_room_guests WHERE room_id = _room AND status = 'approved';
    IF _r.kind = 'together' AND _count >= 4 THEN RAISE EXCEPTION 'room is full'; END IF;
    _new := 'approved';
  ELSE
    _new := 'declined';
  END IF;
  UPDATE public.live_room_guests SET status = _new, updated_at = now()
  WHERE room_id = _room AND user_id = _user AND status = 'requested';
  IF NOT FOUND THEN RAISE EXCEPTION 'request not found'; END IF;
  RETURN _new;
END $$;

CREATE OR REPLACE FUNCTION public.set_listening_playback(
  _room uuid, _track_id uuid, _playing boolean, _position numeric
) RETURNS public.live_rooms LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _me uuid := auth.uid(); _r public.live_rooms;
BEGIN
  IF _me IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;
  IF _position IS NULL OR _position < 0 OR _position > 86400 THEN RAISE EXCEPTION 'invalid playback position'; END IF;
  SELECT * INTO _r FROM public.live_rooms WHERE id = _room FOR UPDATE;
  IF NOT FOUND OR _r.kind <> 'sync' OR _r.status <> 'live' THEN RAISE EXCEPTION 'listening room is not live'; END IF;
  IF _r.host_id <> _me THEN RAISE EXCEPTION 'only the host controls playback'; END IF;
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
END $$;

DROP POLICY "live_rooms_host_insert" ON public.live_rooms;
DROP POLICY "live_rooms auction room opens on the host's own running auction" ON public.live_rooms;
DROP POLICY "live_rooms_host_update" ON public.live_rooms;
DROP POLICY "live_rooms room keeps to the host's own auction" ON public.live_rooms;
CREATE POLICY "Hosts insert valid real rooms" ON public.live_rooms FOR INSERT TO authenticated WITH CHECK (
  auth.uid() = host_id AND (
    (kind IN ('sync', 'together') AND listing_id IS NULL)
    OR (kind = 'auction' AND EXISTS (
      SELECT 1 FROM public.listings l WHERE l.id = listing_id AND l.seller_id = auth.uid()
        AND l.type = 'auction' AND l.status = 'active' AND (l.ends_at IS NULL OR l.ends_at > now())
    ))
  )
);
CREATE POLICY "Only hosts update valid real rooms" ON public.live_rooms FOR UPDATE TO authenticated
  USING (auth.uid() = host_id) WITH CHECK (
    auth.uid() = host_id AND (
      (kind IN ('sync', 'together') AND listing_id IS NULL)
      OR (kind = 'auction' AND EXISTS (
        SELECT 1 FROM public.listings l WHERE l.id = listing_id AND l.seller_id = auth.uid() AND l.type = 'auction'
      ))
    )
  );

CREATE OR REPLACE FUNCTION public.is_conversation_participant(_cid uuid, _uid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT (auth.jwt() ->> 'role' = 'service_role' OR auth.uid() = _uid) AND EXISTS (
    SELECT 1 FROM public.conversation_participants WHERE conversation_id = _cid AND user_id = _uid
  );
$$;

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT (
    auth.jwt() ->> 'role' = 'service_role' OR auth.uid() = _user_id
    OR EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = auth.uid() AND ur.role = 'admin')
  ) AND EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role);
$$;

CREATE OR REPLACE FUNCTION public.is_staff(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT (
    auth.jwt() ->> 'role' = 'service_role' OR auth.uid() = _user_id
    OR EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = auth.uid() AND ur.role = 'admin')
  ) AND EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role IN ('admin', 'moderator'));
$$;

CREATE OR REPLACE FUNCTION public.can_bid(_user_id uuid, _amount numeric)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT (auth.jwt() ->> 'role' = 'service_role' OR auth.uid() = _user_id OR public.is_staff(auth.uid())) AND EXISTS (
    SELECT 1 FROM public.bidder_registrations WHERE user_id = _user_id AND status = 'approved'
      AND (expires_at IS NULL OR expires_at > now()) AND approved_cap IS NOT NULL AND _amount <= approved_cap
  );
$$;

CREATE OR REPLACE FUNCTION public.invites_remaining(_user_id uuid)
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT CASE WHEN auth.jwt() ->> 'role' = 'service_role' OR auth.uid() = _user_id OR public.is_staff(auth.uid()) THEN GREATEST(
    0, COALESCE((SELECT invite_allowance FROM public.profiles WHERE id = _user_id), 17)
      - (SELECT count(*) FROM public.invites WHERE inviter_user_id = _user_id AND status = 'used')::int
  ) ELSE 0 END;
$$;

CREATE OR REPLACE FUNCTION public.has_active_subscription(_user_id uuid, _tier text DEFAULT NULL)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT (auth.jwt() ->> 'role' = 'service_role' OR auth.uid() = _user_id OR public.is_staff(auth.uid())) AND EXISTS (
    SELECT 1 FROM public.subscriptions WHERE user_id = _user_id AND (_tier IS NULL OR tier = _tier)
      AND (status IN ('active','trialing','past_due') OR (status = 'canceled' AND current_period_end > now()))
      AND (current_period_end IS NULL OR current_period_end > now())
  );
$$;

CREATE OR REPLACE FUNCTION public.is_in_circle(_owner_id uuid, _member_id uuid, _circle friend_circle)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT (auth.jwt() ->> 'role' = 'service_role' OR auth.uid() = _member_id OR auth.uid() = _owner_id) AND EXISTS (
    SELECT 1 FROM public.circle_members cm WHERE cm.owner_id = _owner_id AND cm.member_id = _member_id AND cm.circle = _circle
  );
$$;

CREATE OR REPLACE FUNCTION public.is_list_owner(_list uuid, _viewer uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT (auth.jwt() ->> 'role' = 'service_role' OR auth.uid() = _viewer) AND EXISTS (
    SELECT 1 FROM public.saved_lists WHERE id = _list AND owner_id = _viewer
  );
$$;

CREATE OR REPLACE FUNCTION public.is_artist(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p WHERE p.id = _user_id AND p.account_type = 'artist'
      AND (NOT p.is_private OR p.id = auth.uid() OR auth.jwt() ->> 'role' = 'service_role' OR p.id IN (SELECT public.my_accepted_following()))
  );
$$;

CREATE OR REPLACE FUNCTION public.is_seller_suspended(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT (auth.jwt() ->> 'role' = 'service_role' OR auth.uid() = _user_id OR public.is_staff(auth.uid())) AND EXISTS (
    SELECT 1 FROM public.seller_suspensions WHERE user_id = _user_id AND lifted_at IS NULL
  );
$$;

CREATE OR REPLACE FUNCTION public.can_list_items(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT (auth.jwt() ->> 'role' = 'service_role' OR auth.uid() = _user_id OR public.is_staff(auth.uid()))
    AND NOT public.is_seller_suspended(_user_id) AND (
      EXISTS (SELECT 1 FROM public.seller_verifications v WHERE v.user_id = _user_id AND v.status = 'approved')
      OR EXISTS (SELECT 1 FROM public.seller_stripe_accounts a WHERE a.user_id = _user_id AND a.charges_enabled)
    );
$$;

CREATE OR REPLACE FUNCTION public.clear_account_flag(_flag_id uuid, _notes text)
RETURNS public.account_flags LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _row public.account_flags;
BEGIN
  IF NOT public.is_staff(auth.uid()) THEN RAISE EXCEPTION 'forbidden'; END IF;
  SELECT * INTO _row FROM public.account_flags WHERE id = _flag_id AND cleared_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'flag not found or already cleared'; END IF;
  IF _row.user_id = auth.uid() THEN RAISE EXCEPTION 'another staff member must clear this flag'; END IF;
  UPDATE public.account_flags SET cleared_at = now(), cleared_by = auth.uid() WHERE id = _flag_id RETURNING * INTO _row;
  INSERT INTO public.admin_audit_log (actor_id, action, target_type, target_id, after_state, notes)
  VALUES (auth.uid(), 'account.flag.clear', 'user', _row.user_id, to_jsonb(_row), _notes);
  RETURN _row;
END $$;

CREATE OR REPLACE FUNCTION public.validate_invite_code(_code text, _email text DEFAULT NULL, _phone text DEFAULT NULL)
RETURNS TABLE(valid boolean, reason text, inviter_username text, invite_id uuid)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _i public.invites; _u text;
BEGIN
  IF _code IS NULL OR char_length(trim(_code)) > 64 THEN
    RETURN QUERY SELECT false, 'not_found'::text, NULL::text, NULL::uuid; RETURN;
  END IF;
  SELECT * INTO _i FROM public.invites WHERE upper(code) = upper(trim(_code));
  IF NOT FOUND THEN RETURN QUERY SELECT false, 'not_found'::text, NULL::text, NULL::uuid; RETURN; END IF;
  IF _i.status = 'revoked' THEN RETURN QUERY SELECT false, 'revoked'::text, NULL::text, _i.id; RETURN; END IF;
  IF _i.status = 'used' THEN RETURN QUERY SELECT false, 'used'::text, NULL::text, _i.id; RETURN; END IF;
  IF _i.expires_at < now() THEN RETURN QUERY SELECT false, 'expired'::text, NULL::text, _i.id; RETURN; END IF;
  IF _i.invitee_email IS NOT NULL AND (_email IS NULL OR lower(trim(_email)) <> _i.invitee_email) THEN
    RETURN QUERY SELECT false, 'email_mismatch'::text, NULL::text, _i.id; RETURN;
  END IF;
  IF _i.invitee_phone IS NOT NULL AND (_phone IS NULL OR trim(_phone) <> _i.invitee_phone) THEN
    RETURN QUERY SELECT false, 'phone_mismatch'::text, NULL::text, _i.id; RETURN;
  END IF;
  SELECT username INTO _u FROM public.profiles WHERE id = _i.inviter_user_id;
  RETURN QUERY SELECT true, 'ok'::text, _u, _i.id;
END $$;

CREATE OR REPLACE FUNCTION public.generate_invite_code()
RETURNS text LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _code text; _alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
BEGIN
  LOOP
    SELECT string_agg(substr(_alphabet, floor(random() * char_length(_alphabet) + 1)::integer, 1), '')
      INTO _code FROM generate_series(1, 16);
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.invites WHERE code = _code);
  END LOOP;
  RETURN _code;
END $$;