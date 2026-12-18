-- 1. Identity verification rows are written only by the payments functions.
DROP POLICY IF EXISTS "users insert own identity verification" ON public.seller_identity_verifications;

-- 2. Paying is the only way an item becomes sold.
REVOKE EXECUTE ON FUNCTION public.buy_listing(uuid, jsonb) FROM PUBLIC, anon, authenticated;

-- 3. Risk flags: staff read; writes only through flag_account / clear_account_flag.
DROP POLICY IF EXISTS "staff manage flags" ON public.account_flags;
CREATE POLICY "staff read flags" ON public.account_flags
  FOR SELECT TO authenticated
  USING ((SELECT public.is_staff((SELECT auth.uid()))));

-- Staff actions check the caller's role themselves, so signed-in staff may run them.
GRANT EXECUTE ON FUNCTION public.flag_account(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.clear_account_flag(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.grant_extra_invites(uuid, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.remove_listing(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_report(uuid, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.suspend_seller(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.warn_seller(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.lift_seller_suspension(uuid, text) TO authenticated;

-- 4. Invitation codes from a cryptographic random source.
CREATE OR REPLACE FUNCTION public.generate_invite_code()
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _code text; _bytes bytea; _alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
BEGIN
  LOOP
    _bytes := extensions.gen_random_bytes(16);
    SELECT string_agg(substr(_alphabet, (get_byte(_bytes, i) % 32) + 1, 1), '' ORDER BY i)
      INTO _code FROM generate_series(0, 15) AS i;
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.invites WHERE code = _code);
  END LOOP;
  RETURN _code;
END $function$;

-- 5. A phone-bound invitation needs an account with that phone number.
CREATE OR REPLACE FUNCTION public.consume_invite(_code text)
 RETURNS invites
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  IF _i.invitee_email IS NOT NULL AND (_email IS NULL OR lower(_email) <> _i.invitee_email) THEN RAISE EXCEPTION 'invite is locked to a different email'; END IF;
  IF _i.metadata ->> 'claimed_email' IS NOT NULL AND (_email IS NULL OR lower(_email) <> _i.metadata ->> 'claimed_email') THEN RAISE EXCEPTION 'invite was claimed for a different email'; END IF;
  IF _i.invitee_phone IS NOT NULL AND (_phone IS NULL OR _phone = '' OR _phone <> _i.invitee_phone) THEN RAISE EXCEPTION 'invite is locked to a different phone'; END IF;
  IF EXISTS (SELECT 1 FROM public.referral_relationships WHERE invitee_user_id = _uid) THEN RAISE EXCEPTION 'user already used an invite'; END IF;
  UPDATE public.invites SET status = 'used', used_at = now(), invitee_user_id = _uid WHERE id = _i.id RETURNING * INTO _i;
  INSERT INTO public.referral_relationships (inviter_user_id, invitee_user_id, invite_id) VALUES (_i.inviter_user_id, _uid, _i.id);
  INSERT INTO public.invite_events (invite_id, event_type, actor_id) VALUES (_i.id, 'consumed', _uid);
  RETURN _i;
END $function$;

-- 6. Private chats respect blocks and need a real member.
CREATE OR REPLACE FUNCTION public.get_or_create_dm(_other uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _me uuid := auth.uid();
  _cid uuid;
BEGIN
  IF _me IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;
  IF _other IS NULL OR _other = _me THEN RAISE EXCEPTION 'cannot DM yourself'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = _other) THEN RAISE EXCEPTION 'member not found'; END IF;
  IF EXISTS (
    SELECT 1 FROM public.blocks
    WHERE (blocker_id = _me AND blocked_id = _other) OR (blocker_id = _other AND blocked_id = _me)
  ) THEN RAISE EXCEPTION 'messaging is not available with this member'; END IF;

  SELECT cp1.conversation_id INTO _cid
  FROM public.conversation_participants cp1
  JOIN public.conversation_participants cp2
    ON cp1.conversation_id = cp2.conversation_id
   AND cp2.user_id = _other
  WHERE cp1.user_id = _me
  GROUP BY cp1.conversation_id
  HAVING COUNT(*) = 1
  LIMIT 1;

  IF _cid IS NOT NULL THEN
    IF (SELECT COUNT(*) FROM public.conversation_participants WHERE conversation_id = _cid) = 2 THEN
      RETURN _cid;
    END IF;
  END IF;

  INSERT INTO public.conversations DEFAULT VALUES RETURNING id INTO _cid;
  INSERT INTO public.conversation_participants (conversation_id, user_id) VALUES (_cid, _me), (_cid, _other);
  RETURN _cid;
END $function$;

CREATE OR REPLACE FUNCTION public.is_dm_blocked(_cid uuid, _uid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT _uid = auth.uid()
    AND (SELECT COUNT(*) FROM public.conversation_participants WHERE conversation_id = _cid) = 2
    AND EXISTS (
      SELECT 1
      FROM public.conversation_participants cp
      JOIN public.blocks b
        ON (b.blocker_id = cp.user_id AND b.blocked_id = _uid)
        OR (b.blocker_id = _uid AND b.blocked_id = cp.user_id)
      WHERE cp.conversation_id = _cid AND cp.user_id <> _uid
    );
$function$;
REVOKE EXECUTE ON FUNCTION public.is_dm_blocked(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_dm_blocked(uuid, uuid) TO authenticated, service_role;

CREATE POLICY "no messages across a block" ON public.messages
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (NOT public.is_dm_blocked(conversation_id, auth.uid()));

-- 7. Feed match scores are written only by the matching service.
DROP POLICY IF EXISTS "users insert own matches" ON public.feed_interest_matches;
DROP POLICY IF EXISTS "users update own matches" ON public.feed_interest_matches;

-- 8. One email per notification: the sender claims the row before sending.
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS email_queued_at timestamptz;