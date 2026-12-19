-- Launch admissions: one row of owner controls for who may join.
CREATE TABLE public.signup_gate (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  invitations_required boolean NOT NULL DEFAULT true,
  paused boolean NOT NULL DEFAULT false,
  member_cap integer CHECK (member_cap IS NULL OR member_cap > 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid
);
GRANT SELECT ON public.signup_gate TO authenticated;
GRANT ALL ON public.signup_gate TO service_role;
ALTER TABLE public.signup_gate ENABLE ROW LEVEL SECURITY;
CREATE POLICY "staff read signup gate" ON public.signup_gate
  FOR SELECT TO authenticated USING (public.is_staff(auth.uid()));
INSERT INTO public.signup_gate DEFAULT VALUES;

-- 'open', 'paused' or 'full'. Safe to show anyone: it reveals no numbers.
CREATE FUNCTION public.signup_gate_status() RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT COALESCE((
    SELECT CASE
      WHEN g.paused THEN 'paused'
      WHEN g.member_cap IS NOT NULL AND (SELECT count(*) FROM public.profiles) >= g.member_cap THEN 'full'
      ELSE 'open' END
    FROM public.signup_gate g WHERE g.id), 'open');
$$;
GRANT EXECUTE ON FUNCTION public.signup_gate_status() TO anon, authenticated;

-- Why a new account with this email must be refused, or NULL when it may join.
CREATE FUNCTION public.signup_refusal(_email text) RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _status text := public.signup_gate_status();
  _required boolean;
  _e text := lower(trim(COALESCE(_email, '')));
BEGIN
  IF _status <> 'open' THEN RETURN _status; END IF;
  SELECT invitations_required INTO _required FROM public.signup_gate WHERE id;
  IF NOT COALESCE(_required, true) THEN RETURN NULL; END IF;
  IF _e = '' THEN RETURN 'no_invitation'; END IF;
  IF EXISTS (
    SELECT 1 FROM public.invites i
    WHERE i.expires_at >= now()
      AND ((i.status = 'claimed' AND i.metadata ->> 'claimed_email' = _e)
        OR (i.status IN ('pending', 'claimed') AND i.invitee_email = _e))
  ) THEN RETURN NULL; END IF;
  RETURN 'no_invitation';
END $$;
REVOKE ALL ON FUNCTION public.signup_refusal(text) FROM PUBLIC, anon, authenticated;

-- Every way of creating an account passes through here.
CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare _why text := public.signup_refusal(new.email);
begin
  if _why is not null then
    raise exception 'signup_refused:%', _why;
  end if;
  insert into public.profiles (id, username, display_name, avatar_url)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'username', split_part(new.email, '@', 1) || '_' || substr(new.id::text,1,4)),
    coalesce(new.raw_user_meta_data->>'display_name', new.raw_user_meta_data->>'full_name', split_part(new.email,'@',1)),
    new.raw_user_meta_data->>'avatar_url'
  )
  on conflict (id) do nothing;
  return new;
end;
$function$;

CREATE FUNCTION public.set_signup_gate(_paused boolean, _member_cap integer, _invitations_required boolean)
RETURNS public.signup_gate
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _before public.signup_gate; _after public.signup_gate;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::app_role) THEN RAISE EXCEPTION 'forbidden'; END IF;
  IF _member_cap IS NOT NULL AND _member_cap < 1 THEN RAISE EXCEPTION 'The member limit must be at least 1.'; END IF;
  SELECT * INTO _before FROM public.signup_gate WHERE id FOR UPDATE;
  UPDATE public.signup_gate
     SET paused = COALESCE(_paused, paused),
         member_cap = _member_cap,
         invitations_required = COALESCE(_invitations_required, invitations_required),
         updated_at = now(), updated_by = auth.uid()
   WHERE id RETURNING * INTO _after;
  INSERT INTO public.admin_audit_log (actor_id, action, target_type, before_state, after_state)
  VALUES (auth.uid(), 'signup_gate.update', 'signup_gate', to_jsonb(_before), to_jsonb(_after));
  RETURN _after;
END $$;
REVOKE ALL ON FUNCTION public.set_signup_gate(boolean, integer, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_signup_gate(boolean, integer, boolean) TO authenticated;

CREATE FUNCTION public.admin_signup_overview()
RETURNS TABLE(members integer, member_cap integer, paused boolean, invitations_required boolean, status text, reserved integer)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT public.is_staff(auth.uid()) THEN RAISE EXCEPTION 'forbidden'; END IF;
  RETURN QUERY
  SELECT (SELECT count(*) FROM public.profiles)::int, g.member_cap, g.paused, g.invitations_required,
         public.signup_gate_status(),
         (SELECT count(*) FROM public.invites i WHERE i.status IN ('pending','claimed') AND i.expires_at >= now())::int
  FROM public.signup_gate g WHERE g.id;
END $$;
REVOKE ALL ON FUNCTION public.admin_signup_overview() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_signup_overview() TO authenticated;

-- A place is taken by a member who joined and reserved by an invitation still waiting;
-- cancelled and expired invitations give their place back.
CREATE OR REPLACE FUNCTION public.invites_remaining(_user_id uuid)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT CASE WHEN auth.jwt() ->> 'role' = 'service_role' OR auth.uid() = _user_id OR public.is_staff(auth.uid()) THEN GREATEST(
    0, COALESCE((SELECT invite_allowance FROM public.profiles WHERE id = _user_id), 17)
      - (SELECT count(*) FROM public.invites WHERE inviter_user_id = _user_id
          AND (status = 'used' OR (status IN ('pending','claimed') AND expires_at >= now())))::int
  ) ELSE 0 END;
$function$;

CREATE OR REPLACE FUNCTION public.create_invite(_invite_type text, _invitee_email text DEFAULT NULL::text, _invitee_phone text DEFAULT NULL::text)
 RETURNS invites
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _uid uuid := auth.uid();
  _row public.invites;
  _remaining int;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;
  IF _invite_type NOT IN ('email','sms','share_link') THEN
    RAISE EXCEPTION 'invalid invite_type';
  END IF;
  IF _invite_type = 'email' AND (_invitee_email IS NULL OR length(trim(_invitee_email)) = 0) THEN
    RAISE EXCEPTION 'email required';
  END IF;
  IF _invite_type = 'sms' AND (_invitee_phone IS NULL OR length(trim(_invitee_phone)) = 0) THEN
    RAISE EXCEPTION 'phone required';
  END IF;

  -- One invitation at a time per member, so two taps cannot both take the last place.
  PERFORM 1 FROM public.profiles WHERE id = _uid FOR UPDATE;

  UPDATE public.invites SET status = 'expired'
   WHERE inviter_user_id = _uid AND status IN ('pending','claimed') AND expires_at < now();

  SELECT public.invites_remaining(_uid) INTO _remaining;
  IF _remaining <= 0 THEN
    RAISE EXCEPTION 'no invites remaining';
  END IF;

  IF _invitee_email IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.invites
    WHERE inviter_user_id = _uid AND invitee_email = lower(trim(_invitee_email))
      AND status IN ('pending','claimed')
  ) THEN
    RAISE EXCEPTION 'an active invite already exists for that email';
  END IF;
  IF _invitee_phone IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.invites
    WHERE inviter_user_id = _uid AND invitee_phone = trim(_invitee_phone)
      AND status IN ('pending','claimed')
  ) THEN
    RAISE EXCEPTION 'an active invite already exists for that phone';
  END IF;

  INSERT INTO public.invites (code, inviter_user_id, invitee_email, invitee_phone, invite_type)
  VALUES (
    public.generate_invite_code(),
    _uid,
    CASE WHEN _invitee_email IS NULL THEN NULL ELSE lower(trim(_invitee_email)) END,
    CASE WHEN _invitee_phone IS NULL THEN NULL ELSE trim(_invitee_phone) END,
    _invite_type
  ) RETURNING * INTO _row;

  INSERT INTO public.invite_events (invite_id, event_type, actor_id)
  VALUES (_row.id, 'created', _uid);
  RETURN _row;
END $function$;

-- While new members are not being admitted, claiming keeps the place: the invitation gets a fresh 30 days.
CREATE OR REPLACE FUNCTION public.claim_invite_for_email(_code text, _email text)
 RETURNS invites
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _i public.invites; _normalized text := lower(trim(_email));
BEGIN
  IF _normalized IS NULL OR _normalized = '' OR position('@' IN _normalized) = 0 THEN RAISE EXCEPTION 'email required'; END IF;
  SELECT * INTO _i FROM public.invites WHERE upper(code) = upper(trim(_code)) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'invite not found'; END IF;
  IF _i.status IN ('used', 'revoked') THEN RAISE EXCEPTION 'invite is not available'; END IF;
  IF _i.expires_at < now() THEN RAISE EXCEPTION 'invite expired'; END IF;
  IF _i.invitee_phone IS NOT NULL THEN RAISE EXCEPTION 'invite is locked to a phone number'; END IF;
  IF _i.invitee_email IS NOT NULL AND _i.invitee_email <> _normalized THEN RAISE EXCEPTION 'invite is locked to a different email'; END IF;
  IF _i.metadata ->> 'claimed_email' IS NOT NULL AND _i.metadata ->> 'claimed_email' <> _normalized THEN RAISE EXCEPTION 'invite was claimed for a different email'; END IF;
  UPDATE public.invites SET status = 'claimed', claimed_at = COALESCE(claimed_at, now()),
    metadata = jsonb_set(COALESCE(metadata, '{}'::jsonb), '{claimed_email}', to_jsonb(_normalized), true),
    expires_at = CASE WHEN public.signup_gate_status() <> 'open' THEN GREATEST(expires_at, now() + interval '30 days') ELSE expires_at END
  WHERE id = _i.id RETURNING * INTO _i;
  INSERT INTO public.invite_events (invite_id, event_type, actor_id) VALUES (_i.id, 'claimed', auth.uid());
  RETURN _i;
END $function$;
