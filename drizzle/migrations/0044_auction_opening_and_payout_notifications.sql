ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'auction_opened';
ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'payout_sent';

ALTER TABLE public.listings ADD COLUMN IF NOT EXISTS opened_at timestamptz;
COMMENT ON COLUMN public.listings.opened_at IS 'When bidding opened for an auction; set by the server only.';

UPDATE public.listings
SET opened_at = COALESCE(starts_at, created_at)
WHERE type = 'auction' AND opened_at IS NULL AND COALESCE(starts_at, created_at) <= now();

CREATE OR REPLACE FUNCTION public.set_auction_opened_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
DECLARE
  _member boolean := current_user IN ('authenticated', 'anon');
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.type = 'auction' THEN
      -- An auction that starts straight away is open from the first moment.
      NEW.opened_at := CASE WHEN COALESCE(NEW.starts_at, now()) <= now() THEN now() ELSE NULL END;
    ELSE
      NEW.opened_at := NULL;
    END IF;
    RETURN NEW;
  END IF;
  IF _member THEN
    IF NEW.type = 'auction' AND NEW.starts_at IS DISTINCT FROM OLD.starts_at THEN
      NEW.opened_at := CASE WHEN NEW.starts_at <= now() THEN now() ELSE NULL END;
    ELSE
      NEW.opened_at := OLD.opened_at;
    END IF;
  END IF;
  RETURN NEW;
END $function$;

DROP TRIGGER IF EXISTS listings_set_opened_at ON public.listings;
CREATE TRIGGER listings_set_opened_at BEFORE INSERT OR UPDATE ON public.listings
FOR EACH ROW EXECUTE FUNCTION public.set_auction_opened_at();

CREATE OR REPLACE FUNCTION public.settle_due_auctions()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _listing record; _recipient uuid; _sold integer := 0; _ended integer := 0; _ending integer := 0; _reminders integer := 0; _alerts integer := 0; _opened integer := 0;
BEGIN
  SELECT public.deliver_due_auction_reminders() INTO _reminders;
  BEGIN
    SELECT public.deliver_saved_search_alerts() INTO _alerts;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'deliver_saved_search_alerts failed: %', SQLERRM;
  END;
  -- Open auctions whose scheduled start has arrived and tell the seller.
  WITH opened AS (
    UPDATE public.listings SET opened_at = now()
    WHERE type = 'auction' AND status = 'active' AND opened_at IS NULL
      AND starts_at <= now() AND ends_at > now()
    RETURNING id, seller_id, title, ends_at
  )
  INSERT INTO public.notifications (user_id, actor_id, type, listing_id, metadata)
  SELECT seller_id, seller_id, 'auction_opened', id, jsonb_build_object('title', title, 'ends_at', ends_at)
  FROM opened;
  GET DIAGNOSTICS _opened = ROW_COUNT;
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
  RETURN jsonb_build_object('opened', _opened, 'settled_sold', _sold, 'settled_ended', _ended, 'ending_soon_notified', _ending, 'reminders_sent', _reminders, 'search_alerts_sent', _alerts);
END $function$;

CREATE OR REPLACE FUNCTION public.mark_order_released(_order_id uuid, _transfer_id text, _amount_cents integer)
 RETURNS marketplace_orders
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _row public.marketplace_orders;
BEGIN
  UPDATE public.marketplace_orders
  SET payout_status = 'released',
      released_at = now(),
      stripe_transfer_id = _transfer_id,
      updated_at = now()
  WHERE id = _order_id AND payout_status IN ('pending_release','held')
  RETURNING * INTO _row;
  IF NOT FOUND THEN RAISE EXCEPTION 'order not eligible for release'; END IF;
  INSERT INTO public.order_payments (order_id, entry_type, amount_cents, currency, stripe_object_id, environment, notes)
  VALUES (_order_id, 'transfer', _amount_cents, _row.currency, _transfer_id, _row.environment, 'seller payout');
  -- Tell the seller their money is on its way.
  BEGIN
    INSERT INTO public.notifications (user_id, actor_id, type, listing_id, metadata)
    VALUES (_row.seller_id, _row.seller_id, 'payout_sent', _row.listing_id,
            jsonb_build_object('amount_cents', _amount_cents, 'currency', _row.currency, 'order_id', _row.id));
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'payout notification failed: %', SQLERRM;
  END;
  RETURN _row;
END $function$;