-- 1. Members cannot raise their own invitation allowance or membership level.
CREATE OR REPLACE FUNCTION public.guard_profile_privileged_fields()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  -- Server jobs, the payments connection and admins may set these.
  IF auth.uid() IS NULL OR auth.jwt() ->> 'role' = 'service_role'
     OR public.has_role(auth.uid(), 'admin'::app_role) THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.invite_allowance := LEAST(COALESCE(NEW.invite_allowance, 17), 17);
    NEW.subscription_tier := 'free';
    NEW.subscription_status := NULL;
    NEW.subscription_period_end := NULL;
  ELSE
    NEW.invite_allowance := OLD.invite_allowance;
    NEW.subscription_tier := OLD.subscription_tier;
    NEW.subscription_status := OLD.subscription_status;
    NEW.subscription_period_end := OLD.subscription_period_end;
  END IF;
  RETURN NEW;
END $function$;
REVOKE EXECUTE ON FUNCTION public.guard_profile_privileged_fields() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_guard_profile_privileged_fields ON public.profiles;
CREATE TRIGGER trg_guard_profile_privileged_fields
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.guard_profile_privileged_fields();

-- 2. Ended rooms stay readable only for the host and guests who were let in.
DROP POLICY IF EXISTS "live_rooms open rooms, host and guests read" ON public.live_rooms;
CREATE POLICY "live_rooms open rooms, host and guests read" ON public.live_rooms
  FOR SELECT
  USING (
    status = ANY (ARRAY['scheduled'::text, 'live'::text])
    OR host_id = (SELECT auth.uid())
    OR id IN (
      SELECT g.room_id FROM public.live_room_guests g
      WHERE g.user_id = (SELECT auth.uid()) AND g.status = 'approved'
    )
  );

-- 3. A phone-bound invitation cannot be re-bound to an email address.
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
  UPDATE public.invites SET status = 'claimed', claimed_at = COALESCE(claimed_at, now()), metadata = jsonb_set(COALESCE(metadata, '{}'::jsonb), '{claimed_email}', to_jsonb(_normalized), true)
  WHERE id = _i.id RETURNING * INTO _i;
  INSERT INTO public.invite_events (invite_id, event_type, actor_id) VALUES (_i.id, 'claimed', auth.uid());
  RETURN _i;
END $function$;

-- 4. Private key the database uses to identify itself to the email sender.
CREATE TABLE IF NOT EXISTS public.internal_keys (
  name text PRIMARY KEY,
  value text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON public.internal_keys FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.internal_keys TO service_role;
ALTER TABLE public.internal_keys ENABLE ROW LEVEL SECURITY;
-- No policies: members can never read it.
INSERT INTO public.internal_keys (name, value)
VALUES ('notify_user', encode(extensions.gen_random_bytes(32), 'hex'))
ON CONFLICT (name) DO NOTHING;

CREATE OR REPLACE FUNCTION public.send_notification_email()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _key text;
BEGIN
  IF NEW.type IN ('outbid', 'auction_won', 'item_sold') THEN
    BEGIN
      SELECT value INTO _key FROM public.internal_keys WHERE name = 'notify_user';
      IF _key IS NOT NULL THEN
        PERFORM net.http_post(
          url := 'https://feyjpokiaprcmitwyner.supabase.co/functions/v1/notify-user',
          headers := jsonb_build_object('Content-Type', 'application/json', 'x-internal-key', _key),
          body := jsonb_build_object('notificationId', NEW.id)
        );
      END IF;
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'send_notification_email failed: %', SQLERRM;
    END;
  END IF;
  RETURN NEW;
END $function$;

-- 5. Same block rule, evaluated once per statement.
DROP POLICY IF EXISTS "no messages across a block" ON public.messages;
CREATE POLICY "no messages across a block" ON public.messages
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (NOT public.is_dm_blocked(conversation_id, (SELECT auth.uid())));