-- lovable-cron-fallback-reviewed: auctions and member reminders require at most one-minute delivery delay; retain one existing consolidated job, 1440 runs/day
CREATE OR REPLACE FUNCTION public.send_notification_email()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NEW.type IN ('outbid', 'auction_won', 'item_sold') THEN
    PERFORM net.http_post(
      url := 'https://feyjpokiaprcmitwyner.supabase.co/functions/v1/notify-user',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'apikey', 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZleWpwb2tpYXByY21pdHd5bmVyIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzc5NjkzOTEsImV4cCI6MjA5MzU0NTM5MX0.6cPkeq9dGq6HYIeWDK2GO-ysQNxBSrog2I4L6ESMXXc',
        'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZleWpwb2tpYXByY21pdHd5bmVyIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzc5NjkzOTEsImV4cCI6MjA5MzU0NTM5MX0.6cPkeq9dGq6HYIeWDK2GO-ysQNxBSrog2I4L6ESMXXc'
      ),
      body := jsonb_build_object('notificationId', NEW.id)
    );
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_send_notification_email ON public.notifications;
CREATE TRIGGER trg_send_notification_email AFTER INSERT ON public.notifications
  FOR EACH ROW EXECUTE FUNCTION public.send_notification_email();

CREATE OR REPLACE FUNCTION public.notify_outbid()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _prev_bidder uuid; _seller uuid; _title text;
BEGIN
  SELECT current_bidder_id, seller_id, title INTO _prev_bidder, _seller, _title
  FROM public.listings WHERE id = NEW.listing_id;
  IF _prev_bidder IS NOT NULL AND _prev_bidder <> NEW.bidder_id THEN
    INSERT INTO public.notifications (user_id, actor_id, type, listing_id, metadata)
    VALUES (_prev_bidder, NEW.bidder_id, 'outbid', NEW.listing_id, jsonb_build_object('amount', NEW.amount, 'title', _title));
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.settle_due_auctions()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  _listing record; _recipient uuid; _sold integer := 0; _ended integer := 0; _ending integer := 0; _reminders integer := 0;
BEGIN
  SELECT public.deliver_due_auction_reminders() INTO _reminders;
  FOR _listing IN
    SELECT id, seller_id, current_bidder_id, current_bid, title FROM public.listings
    WHERE type = 'auction' AND status = 'active' AND ends_at <= now() FOR UPDATE
  LOOP
    UPDATE public.listings SET
      status = CASE WHEN _listing.current_bidder_id IS NOT NULL THEN 'sold'::listing_status ELSE 'ended'::listing_status END,
      sold_at = CASE WHEN _listing.current_bidder_id IS NOT NULL THEN now() ELSE NULL END,
      updated_at = now()
    WHERE id = _listing.id AND status = 'active';
    IF NOT FOUND THEN CONTINUE; END IF;
    IF _listing.current_bidder_id IS NOT NULL THEN
      _sold := _sold + 1;
      INSERT INTO public.notifications (user_id, actor_id, type, listing_id, metadata)
      VALUES (_listing.current_bidder_id, _listing.seller_id, 'auction_won', _listing.id, jsonb_build_object('amount', _listing.current_bid, 'title', _listing.title));
      INSERT INTO public.notifications (user_id, actor_id, type, listing_id, metadata)
      VALUES (_listing.seller_id, _listing.current_bidder_id, 'item_sold', _listing.id, jsonb_build_object('amount', _listing.current_bid, 'title', _listing.title));
    ELSE
      _ended := _ended + 1;
    END IF;
  END LOOP;
  FOR _listing IN
    SELECT id, seller_id, current_bidder_id, title FROM public.listings
    WHERE type = 'auction' AND status = 'active'
      AND ends_at >= now() + interval '59 minutes' AND ends_at <= now() + interval '60 minutes'
  LOOP
    FOREACH _recipient IN ARRAY ARRAY[_listing.seller_id, _listing.current_bidder_id] LOOP
      IF _recipient IS NULL THEN CONTINUE; END IF;
      IF NOT EXISTS (SELECT 1 FROM public.notifications WHERE user_id = _recipient AND listing_id = _listing.id AND type = 'auction_ending') THEN
        INSERT INTO public.notifications (user_id, actor_id, type, listing_id, metadata)
        VALUES (_recipient, NULL, 'auction_ending', _listing.id, jsonb_build_object('title', _listing.title, 'ends_in', '1h'));
        _ending := _ending + 1;
      END IF;
    END LOOP;
  END LOOP;
  RETURN jsonb_build_object('settled_sold', _sold, 'settled_ended', _ended, 'ending_soon_notified', _ending, 'reminders_sent', _reminders);
END $$;
REVOKE ALL ON FUNCTION public.settle_due_auctions() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.settle_due_auctions() TO service_role;

SELECT cron.unschedule('settle-auctions-every-minute');
SELECT cron.schedule('settle-auctions-every-minute', '* * * * *', 'SELECT public.settle_due_auctions();');

CREATE OR REPLACE FUNCTION public.claim_invite_for_email(_code text, _email text)
RETURNS public.invites LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _i public.invites; _normalized text := lower(trim(_email));
BEGIN
  IF _normalized IS NULL OR _normalized = '' OR position('@' IN _normalized) = 0 THEN RAISE EXCEPTION 'email required'; END IF;
  SELECT * INTO _i FROM public.invites WHERE upper(code) = upper(trim(_code)) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'invite not found'; END IF;
  IF _i.status IN ('used', 'revoked') THEN RAISE EXCEPTION 'invite is not available'; END IF;
  IF _i.expires_at < now() THEN RAISE EXCEPTION 'invite expired'; END IF;
  IF _i.invitee_email IS NOT NULL AND _i.invitee_email <> _normalized THEN RAISE EXCEPTION 'invite is locked to a different email'; END IF;
  IF _i.metadata ->> 'claimed_email' IS NOT NULL AND _i.metadata ->> 'claimed_email' <> _normalized THEN RAISE EXCEPTION 'invite was claimed for a different email'; END IF;
  UPDATE public.invites SET status = 'claimed', claimed_at = COALESCE(claimed_at, now()), metadata = jsonb_set(COALESCE(metadata, '{}'::jsonb), '{claimed_email}', to_jsonb(_normalized), true)
  WHERE id = _i.id RETURNING * INTO _i;
  INSERT INTO public.invite_events (invite_id, event_type, actor_id) VALUES (_i.id, 'claimed', auth.uid());
  RETURN _i;
END $$;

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
  IF _i.invitee_phone IS NOT NULL AND _phone IS NOT NULL AND _phone <> _i.invitee_email THEN RAISE EXCEPTION 'invite is locked to a different phone'; END IF;
  IF EXISTS (SELECT 1 FROM public.referral_relationships WHERE invitee_user_id = _uid) THEN RAISE EXCEPTION 'user already used an invite'; END IF;
  UPDATE public.invites SET status = 'used', used_at = now(), invitee_user_id = _uid WHERE id = _i.id RETURNING * INTO _i;
  INSERT INTO public.referral_relationships (inviter_user_id, invitee_user_id, invite_id) VALUES (_i.inviter_user_id, _uid, _i.id);
  INSERT INTO public.invite_events (invite_id, event_type, actor_id) VALUES (_i.id, 'consumed', _uid);
  RETURN _i;
END $$;

CREATE OR REPLACE FUNCTION public.consume_claimed_invite()
RETURNS public.invites LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _email text; _code text; _result public.invites;
BEGIN
  SELECT lower(email) INTO _email FROM auth.users WHERE id = auth.uid();
  IF _email IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;
  SELECT code INTO _code FROM public.invites WHERE status = 'claimed' AND metadata ->> 'claimed_email' = _email AND expires_at >= now()
    ORDER BY claimed_at DESC LIMIT 1;
  IF _code IS NULL THEN RAISE EXCEPTION 'no claimed invite for this email'; END IF;
  SELECT * INTO _result FROM public.consume_invite(_code);
  RETURN _result;
END $$;

DROP POLICY "Listening members add their own reactions" ON public.listening_reactions;
CREATE POLICY "Listening members add their own reactions" ON public.listening_reactions
  FOR INSERT TO authenticated WITH CHECK (
    user_id = (SELECT auth.uid()) AND public.is_hangout_participant(room_id, (SELECT auth.uid()))
  );