ALTER TABLE public.live_rooms ADD COLUMN description text;

CREATE OR REPLACE FUNCTION public.consume_invite(_code text)
RETURNS public.invites LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _uid uuid := auth.uid(); _i public.invites; _confirmed timestamptz; _email text; _phone text;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;
  SELECT email_confirmed_at, email, phone INTO _confirmed, _email, _phone FROM auth.users WHERE id = _uid;
  IF _confirmed IS NULL THEN RAISE EXCEPTION 'email not verified'; END IF;
  SELECT * INTO _i FROM public.invites WHERE upper(code) = upper(trim(_code)) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'invite not found'; END IF;
  IF _i.status = 'used' THEN
    IF _i.invitee_user_id = _uid THEN RETURN _i; END IF;
    RAISE EXCEPTION 'invite already used';
  END IF;
  IF _i.status = 'revoked' THEN RAISE EXCEPTION 'invite revoked'; END IF;
  IF _i.expires_at < now() THEN RAISE EXCEPTION 'invite expired'; END IF;
  IF _i.inviter_user_id = _uid THEN RAISE EXCEPTION 'cannot use your own invite'; END IF;
  IF _i.invitee_email IS NOT NULL AND lower(_email) <> _i.invitee_email THEN RAISE EXCEPTION 'invite is locked to a different email'; END IF;
  IF _i.metadata ->> 'claimed_email' IS NOT NULL AND lower(_email) <> _i.metadata ->> 'claimed_email' THEN RAISE EXCEPTION 'invite was claimed for a different email'; END IF;
  IF _i.invitee_phone IS NOT NULL AND _phone IS NOT NULL AND _phone <> _i.invitee_phone THEN RAISE EXCEPTION 'invite is locked to a different phone'; END IF;
  IF EXISTS (SELECT 1 FROM public.referral_relationships WHERE invitee_user_id = _uid) THEN RAISE EXCEPTION 'user already used an invite'; END IF;
  UPDATE public.invites SET status = 'used', used_at = now(), invitee_user_id = _uid WHERE id = _i.id RETURNING * INTO _i;
  INSERT INTO public.referral_relationships (inviter_user_id, invitee_user_id, invite_id) VALUES (_i.inviter_user_id, _uid, _i.id);
  INSERT INTO public.invite_events (invite_id, event_type, actor_id) VALUES (_i.id, 'consumed', _uid);
  RETURN _i;
END $$;