ALTER TABLE public.listings ADD COLUMN starts_at timestamptz;
COMMENT ON COLUMN public.listings.starts_at IS 'When bidding opens for an auction. Set by guard_auction_listing; never null for auctions.';
UPDATE public.listings SET starts_at = created_at WHERE type = 'auction' AND starts_at IS NULL;
GRANT SELECT (starts_at) ON public.listings TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.guard_auction_listing()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  _member boolean := current_user IN ('authenticated', 'anon');
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.type = 'auction' THEN
      IF _member THEN
        NEW.current_bid := NULL;
        NEW.current_bidder_id := NULL;
        NEW.status := 'active';
        NEW.sold_at := NULL;
        NEW.buyer_shipping := NULL;
      END IF;
      IF NEW.starting_bid IS NULL OR NEW.starting_bid <= 0 THEN
        RAISE EXCEPTION 'Set a starting bid above zero';
      END IF;
      IF NEW.starts_at IS NULL OR (_member AND NEW.starts_at < now()) THEN
        NEW.starts_at := now();
      END IF;
      IF NEW.ends_at IS NULL OR NEW.ends_at <= NEW.starts_at OR NEW.ends_at <= now() THEN
        RAISE EXCEPTION 'The auction must end after it starts';
      END IF;
    END IF;
    RETURN NEW;
  END IF;

  IF _member AND OLD.type = 'auction' THEN
    IF NEW.type IS DISTINCT FROM OLD.type
       OR NEW.seller_id IS DISTINCT FROM OLD.seller_id
       OR NEW.current_bid IS DISTINCT FROM OLD.current_bid
       OR NEW.current_bidder_id IS DISTINCT FROM OLD.current_bidder_id
       OR NEW.sold_at IS DISTINCT FROM OLD.sold_at
       OR NEW.buyer_shipping IS DISTINCT FROM OLD.buyer_shipping THEN
      RAISE EXCEPTION 'Bids and sale details cannot be edited';
    END IF;
    IF NEW.status IS DISTINCT FROM OLD.status
       AND NOT (OLD.status = 'active' AND NEW.status = 'cancelled') THEN
      RAISE EXCEPTION 'An auction can only be cancelled while it is running';
    END IF;
    IF NEW.starts_at IS DISTINCT FROM OLD.starts_at
       OR NEW.ends_at IS DISTINCT FROM OLD.ends_at
       OR NEW.starting_bid IS DISTINCT FROM OLD.starting_bid THEN
      IF OLD.status <> 'active' OR OLD.current_bidder_id IS NOT NULL
         OR EXISTS (SELECT 1 FROM public.bids b WHERE b.listing_id = OLD.id) THEN
        RAISE EXCEPTION 'Times and starting bid cannot change once bidding has begun';
      END IF;
      IF NEW.starting_bid IS NULL OR NEW.starting_bid <= 0 THEN
        RAISE EXCEPTION 'Set a starting bid above zero';
      END IF;
      IF NEW.starts_at IS NULL OR NEW.ends_at IS NULL
         OR NEW.ends_at <= NEW.starts_at OR NEW.ends_at <= now() THEN
        RAISE EXCEPTION 'The auction must end after it starts';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER guard_auction_listing
BEFORE INSERT OR UPDATE ON public.listings
FOR EACH ROW EXECUTE FUNCTION public.guard_auction_listing();

CREATE OR REPLACE FUNCTION public.validate_bid()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _l public.listings%ROWTYPE;
  _min numeric;
BEGIN
  SELECT * INTO _l FROM public.listings WHERE id = NEW.listing_id FOR UPDATE;
  IF NOT FOUND OR _l.type <> 'auction' THEN
    RAISE EXCEPTION 'This item is not an auction';
  END IF;
  IF _l.status <> 'active' THEN
    RAISE EXCEPTION 'This auction is closed';
  END IF;
  IF _l.starts_at IS NOT NULL AND _l.starts_at > now() THEN
    RAISE EXCEPTION 'Bidding has not opened yet';
  END IF;
  IF _l.ends_at IS NOT NULL AND _l.ends_at <= now() THEN
    RAISE EXCEPTION 'This auction has ended';
  END IF;
  IF _l.seller_id = NEW.bidder_id THEN
    RAISE EXCEPTION 'You cannot bid on your own item';
  END IF;
  _min := CASE WHEN _l.current_bid IS NULL THEN COALESCE(_l.starting_bid, 0) ELSE _l.current_bid + 1 END;
  IF NEW.amount < _min THEN
    RAISE EXCEPTION 'Bid must be at least %', to_char(_min, 'FM999999999990.00');
  END IF;
  NEW.created_at := now();
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.validate_bid() FROM PUBLIC, anon, authenticated;

-- Named to run before trg_notify_outbid so the item is locked first.
CREATE TRIGGER bid_validate
BEFORE INSERT ON public.bids
FOR EACH ROW EXECUTE FUNCTION public.validate_bid();

DROP POLICY "approved bidders insert bids" ON public.bids;
CREATE POLICY "approved bidders insert bids" ON public.bids
FOR INSERT TO authenticated
WITH CHECK (
  (SELECT auth.uid()) = bidder_id
  AND public.can_bid((SELECT auth.uid()), amount)
  AND EXISTS (SELECT 1 FROM public.listings l WHERE l.id = bids.listing_id AND l.type = 'auction')
);

CREATE INDEX IF NOT EXISTS bids_listing_created_idx ON public.bids (listing_id, created_at DESC);
CREATE INDEX IF NOT EXISTS bids_bidder_idx ON public.bids (bidder_id);

ALTER PUBLICATION supabase_realtime ADD TABLE public.bids;