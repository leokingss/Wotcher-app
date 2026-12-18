GRANT SELECT, INSERT, DELETE ON public.listing_favorites TO authenticated;
GRANT ALL ON public.listing_favorites TO service_role;

ALTER TABLE public.auction_reminders ADD COLUMN kind text NOT NULL DEFAULT 'end' CHECK (kind IN ('start','end'));
ALTER TABLE public.auction_reminders DROP CONSTRAINT auction_reminders_user_id_listing_id_key;
ALTER TABLE public.auction_reminders ADD CONSTRAINT auction_reminders_user_listing_kind_key UNIQUE (user_id, listing_id, kind);

-- The reminder time always comes from the auction's real start or end time.
CREATE OR REPLACE FUNCTION public.set_auction_reminder_time()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE _starts timestamptz; _ends timestamptz; _status public.listing_status; _type public.listing_type; _base timestamptz;
BEGIN
  SELECT starts_at, ends_at, status, type INTO _starts, _ends, _status, _type FROM public.listings WHERE id = NEW.listing_id;
  IF _ends IS NULL OR _type <> 'auction' OR _status <> 'active' THEN
    RAISE EXCEPTION 'auction is not running';
  END IF;
  IF NEW.kind = 'start' THEN
    IF _starts IS NULL OR _starts <= now() THEN
      RAISE EXCEPTION 'auction has already started';
    END IF;
    _base := _starts;
  ELSE
    _base := _ends;
  END IF;
  NEW.remind_at := _base - make_interval(mins => NEW.minutes_before);
  IF NEW.remind_at <= now() THEN
    RAISE EXCEPTION 'too late for this reminder';
  END IF;
  NEW.sent_at := NULL;
  RETURN NEW;
END $$;

DROP TRIGGER trg_set_auction_reminder_time ON public.auction_reminders;
CREATE TRIGGER trg_set_auction_reminder_time
  BEFORE INSERT OR UPDATE OF minutes_before, listing_id, kind ON public.auction_reminders
  FOR EACH ROW EXECUTE FUNCTION public.set_auction_reminder_time();

-- Reminders not yet sent follow the auction when its seller changes the times.
CREATE OR REPLACE FUNCTION public.resync_auction_reminders()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  UPDATE public.auction_reminders r
  SET remind_at = (CASE WHEN r.kind = 'start' THEN NEW.starts_at ELSE NEW.ends_at END) - make_interval(mins => r.minutes_before)
  WHERE r.listing_id = NEW.id AND r.sent_at IS NULL
    AND (CASE WHEN r.kind = 'start' THEN NEW.starts_at ELSE NEW.ends_at END) IS NOT NULL;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.resync_auction_reminders() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_resync_auction_reminders
  AFTER UPDATE OF starts_at, ends_at ON public.listings
  FOR EACH ROW WHEN (OLD.starts_at IS DISTINCT FROM NEW.starts_at OR OLD.ends_at IS DISTINCT FROM NEW.ends_at)
  EXECUTE FUNCTION public.resync_auction_reminders();

CREATE OR REPLACE FUNCTION public.deliver_due_auction_reminders()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE _n integer;
BEGIN
  WITH due AS (
    UPDATE public.auction_reminders r SET sent_at = now()
    FROM public.listings l
    WHERE l.id = r.listing_id AND r.sent_at IS NULL AND r.remind_at <= now()
    RETURNING r.user_id, r.listing_id, r.minutes_before, r.kind, l.title, l.seller_id, l.status, l.starts_at, l.ends_at
  ), ins AS (
    INSERT INTO public.notifications (user_id, actor_id, type, listing_id, metadata)
    SELECT user_id, seller_id, 'auction_ending', listing_id,
           jsonb_build_object('title', title, 'reminder', true, 'minutes_before', minutes_before, 'reminder_kind', kind)
    FROM due
    WHERE status = 'active' AND ends_at > now() AND (kind = 'end' OR starts_at > now())
    RETURNING 1
  )
  SELECT count(*) INTO _n FROM ins;
  RETURN _n;
END $$;
REVOKE ALL ON FUNCTION public.deliver_due_auction_reminders() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.deliver_due_auction_reminders() TO service_role;
REVOKE ALL ON FUNCTION public.set_auction_reminder_time() FROM PUBLIC, anon, authenticated;