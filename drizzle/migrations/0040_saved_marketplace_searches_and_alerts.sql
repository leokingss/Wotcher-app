CREATE TABLE public.saved_market_searches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  category text CHECK (category IS NULL OR category IN ('clothing','shoes','watches','glasses','jewelry','paintings','furniture','books','tech','beauty','other')),
  listing_type text NOT NULL DEFAULT 'all' CHECK (listing_type IN ('all','fixed','auction')),
  min_price numeric CHECK (min_price IS NULL OR min_price >= 0),
  max_price numeric CHECK (max_price IS NULL OR max_price >= 0),
  time_left text CHECK (time_left IS NULL OR time_left IN ('1h','24h','3d','7d')),
  alerts_enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT saved_search_price_order CHECK (min_price IS NULL OR max_price IS NULL OR min_price <= max_price),
  CONSTRAINT saved_search_time_needs_auction CHECK (time_left IS NULL OR listing_type = 'auction'),
  CONSTRAINT saved_search_has_a_filter CHECK (category IS NOT NULL OR listing_type <> 'all' OR min_price IS NOT NULL OR max_price IS NOT NULL)
);
CREATE UNIQUE INDEX saved_market_searches_unique ON public.saved_market_searches
  (user_id, coalesce(category, ''), listing_type, coalesce(min_price, -1), coalesce(max_price, -1), coalesce(time_left, ''));
CREATE INDEX saved_market_searches_alerts_idx ON public.saved_market_searches (alerts_enabled) WHERE alerts_enabled;

GRANT SELECT, INSERT, DELETE ON public.saved_market_searches TO authenticated;
GRANT UPDATE (alerts_enabled) ON public.saved_market_searches TO authenticated;
GRANT ALL ON public.saved_market_searches TO service_role;
ALTER TABLE public.saved_market_searches ENABLE ROW LEVEL SECURITY;
CREATE POLICY "members read own saved searches" ON public.saved_market_searches FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY "members add own saved searches" ON public.saved_market_searches FOR INSERT TO authenticated WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY "members update own saved searches" ON public.saved_market_searches FOR UPDATE TO authenticated USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY "members delete own saved searches" ON public.saved_market_searches FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()));

CREATE OR REPLACE FUNCTION public.limit_saved_market_searches()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF (SELECT count(*) FROM public.saved_market_searches WHERE user_id = NEW.user_id) >= 20 THEN
    RAISE EXCEPTION 'You can keep up to 20 saved searches.' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.limit_saved_market_searches() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER limit_saved_market_searches BEFORE INSERT ON public.saved_market_searches
  FOR EACH ROW EXECUTE FUNCTION public.limit_saved_market_searches();

CREATE TABLE public.saved_search_alerts (
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  listing_id uuid NOT NULL REFERENCES public.listings(id) ON DELETE CASCADE,
  search_id uuid REFERENCES public.saved_market_searches(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, listing_id)
);
CREATE INDEX saved_search_alerts_listing_idx ON public.saved_search_alerts (listing_id);
CREATE INDEX saved_search_alerts_search_idx ON public.saved_search_alerts (search_id);
GRANT ALL ON public.saved_search_alerts TO service_role;
ALTER TABLE public.saved_search_alerts ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS listings_active_ends_at_idx ON public.listings (ends_at) WHERE status = 'active';

-- Whether a member may see an item, mirroring the listing and post read rules.
CREATE OR REPLACE FUNCTION public.member_can_see_listing(_user uuid, _listing uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.listings l
    JOIN public.profiles sp ON sp.id = l.seller_id
    WHERE l.id = _listing
      AND (NOT sp.is_private OR EXISTS (
            SELECT 1 FROM public.follows f
            WHERE f.follower_id = _user AND f.following_id = l.seller_id AND f.status = 'accepted'))
      AND (l.post_id IS NULL OR EXISTS (
            SELECT 1 FROM public.posts p
            WHERE p.id = l.post_id
              AND (p.audience_circle IS NULL OR public.is_in_circle(p.user_id, _user, p.audience_circle))))
      AND NOT EXISTS (
            SELECT 1 FROM public.blocks b
            WHERE (b.blocker_id = _user AND b.blocked_id = l.seller_id)
               OR (b.blocker_id = l.seller_id AND b.blocked_id = _user))
  );
$$;
REVOKE ALL ON FUNCTION public.member_can_see_listing(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.member_can_see_listing(uuid, uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.deliver_saved_search_alerts()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _n integer;
BEGIN
  WITH matches AS (
    SELECT DISTINCT ON (s.user_id, l.id)
           s.user_id, s.id AS search_id, l.id AS listing_id, l.seller_id, l.title
    FROM public.saved_market_searches s
    CROSS JOIN LATERAL (
      SELECT CASE s.time_left WHEN '1h' THEN interval '1 hour' WHEN '24h' THEN interval '24 hours'
                              WHEN '3d' THEN interval '3 days' WHEN '7d' THEN interval '7 days' END AS win
    ) w
    JOIN public.listings l
      ON l.status = 'active'
     AND l.seller_id <> s.user_id
     AND (l.type = 'fixed' OR l.ends_at > now())
     AND (s.category IS NULL OR l.category = s.category)
     AND (s.listing_type = 'all' OR l.type::text = s.listing_type)
     AND (s.min_price IS NULL OR l.display_price >= s.min_price)
     AND (s.max_price IS NULL OR l.display_price <= s.max_price)
     AND (w.win IS NULL OR (l.type = 'auction' AND l.ends_at <= now() + w.win))
     -- Only items that appeared, or came inside the chosen time, after the search was saved.
     AND (l.created_at > s.created_at OR (w.win IS NOT NULL AND l.ends_at - w.win > s.created_at))
     -- Bounded look-back, so each run stays small.
     AND (l.created_at > now() - interval '1 day' OR (w.win IS NOT NULL AND l.ends_at - w.win > now() - interval '1 day'))
    WHERE s.alerts_enabled
      AND NOT EXISTS (SELECT 1 FROM public.saved_search_alerts a WHERE a.user_id = s.user_id AND a.listing_id = l.id)
      AND public.member_can_see_listing(s.user_id, l.id)
    ORDER BY s.user_id, l.id, s.created_at
  ), marked AS (
    INSERT INTO public.saved_search_alerts (user_id, listing_id, search_id)
    SELECT user_id, listing_id, search_id FROM matches
    ON CONFLICT DO NOTHING
    RETURNING user_id, listing_id, search_id
  ), ins AS (
    INSERT INTO public.notifications (user_id, actor_id, type, listing_id, metadata)
    SELECT m.user_id, m.seller_id, 'new_listing', m.listing_id,
           jsonb_build_object('title', m.title, 'saved_search', true, 'search_id', m.search_id)
    FROM matches m JOIN marked k ON k.user_id = m.user_id AND k.listing_id = m.listing_id
    RETURNING 1
  )
  SELECT count(*) INTO _n FROM ins;
  RETURN _n;
END $$;
REVOKE ALL ON FUNCTION public.deliver_saved_search_alerts() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.deliver_saved_search_alerts() TO service_role;

-- The every-minute auction check also delivers saved-search alerts.
CREATE OR REPLACE FUNCTION public.settle_due_auctions()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _listing record; _recipient uuid; _sold integer := 0; _ended integer := 0; _ending integer := 0; _reminders integer := 0; _alerts integer := 0;
BEGIN
  SELECT public.deliver_due_auction_reminders() INTO _reminders;
  BEGIN
    SELECT public.deliver_saved_search_alerts() INTO _alerts;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'deliver_saved_search_alerts failed: %', SQLERRM;
  END;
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
  RETURN jsonb_build_object('settled_sold', _sold, 'settled_ended', _ended, 'ending_soon_notified', _ending, 'reminders_sent', _reminders, 'search_alerts_sent', _alerts);
END $function$;

-- Followers are told about a new item only when approved and allowed to see it.
CREATE OR REPLACE FUNCTION public.notify_followers_new_listing()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  INSERT INTO public.notifications (user_id, actor_id, type, listing_id)
  SELECT f.follower_id, NEW.seller_id, 'new_listing', NEW.id
  FROM public.follows f
  WHERE f.following_id = NEW.seller_id AND f.status = 'accepted'
    AND public.member_can_see_listing(f.follower_id, NEW.id);
  RETURN NEW;
END $function$;