CREATE TABLE public.auction_reminders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  listing_id uuid NOT NULL REFERENCES public.listings(id) ON DELETE CASCADE,
  minutes_before integer NOT NULL CHECK (minutes_before > 0 AND minutes_before <= 10080),
  remind_at timestamptz NOT NULL,
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, listing_id)
);
CREATE INDEX auction_reminders_listing_idx ON public.auction_reminders (listing_id);
CREATE INDEX auction_reminders_due_idx ON public.auction_reminders (remind_at) WHERE sent_at IS NULL;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.auction_reminders TO authenticated;
GRANT ALL ON public.auction_reminders TO service_role;
ALTER TABLE public.auction_reminders ENABLE ROW LEVEL SECURITY;

CREATE POLICY "members read own reminders" ON public.auction_reminders FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY "members add own reminders" ON public.auction_reminders FOR INSERT TO authenticated WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY "members change own reminders" ON public.auction_reminders FOR UPDATE TO authenticated USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY "members remove own reminders" ON public.auction_reminders FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()));

-- The reminder time always comes from the auction's real end time.
CREATE OR REPLACE FUNCTION public.set_auction_reminder_time()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE _ends timestamptz; _status public.listing_status; _type public.listing_type;
BEGIN
  SELECT ends_at, status, type INTO _ends, _status, _type FROM public.listings WHERE id = NEW.listing_id;
  IF _ends IS NULL OR _type <> 'auction' OR _status <> 'active' THEN
    RAISE EXCEPTION 'auction is not running';
  END IF;
  NEW.remind_at := _ends - make_interval(mins => NEW.minutes_before);
  IF NEW.remind_at <= now() THEN
    RAISE EXCEPTION 'too late for this reminder';
  END IF;
  NEW.sent_at := NULL;
  RETURN NEW;
END $$;

CREATE TRIGGER trg_set_auction_reminder_time
  BEFORE INSERT OR UPDATE OF minutes_before, listing_id ON public.auction_reminders
  FOR EACH ROW EXECUTE FUNCTION public.set_auction_reminder_time();

CREATE OR REPLACE FUNCTION public.deliver_due_auction_reminders()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE _n integer;
BEGIN
  WITH due AS (
    UPDATE public.auction_reminders r SET sent_at = now()
    FROM public.listings l
    WHERE l.id = r.listing_id AND r.sent_at IS NULL AND r.remind_at <= now()
    RETURNING r.user_id, r.listing_id, r.minutes_before, l.title, l.seller_id, l.status, l.ends_at
  ), ins AS (
    INSERT INTO public.notifications (user_id, actor_id, type, listing_id, metadata)
    SELECT user_id, seller_id, 'auction_ending', listing_id,
           jsonb_build_object('title', title, 'reminder', true, 'minutes_before', minutes_before)
    FROM due WHERE status = 'active' AND ends_at > now()
    RETURNING 1
  )
  SELECT count(*) INTO _n FROM ins;
  RETURN _n;
END $$;

REVOKE ALL ON FUNCTION public.deliver_due_auction_reminders() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.deliver_due_auction_reminders() TO service_role;
REVOKE ALL ON FUNCTION public.set_auction_reminder_time() FROM PUBLIC, anon, authenticated;