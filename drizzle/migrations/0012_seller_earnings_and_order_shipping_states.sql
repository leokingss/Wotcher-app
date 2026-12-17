ALTER TABLE public.marketplace_orders DROP CONSTRAINT marketplace_orders_status_check;
ALTER TABLE public.marketplace_orders ADD CONSTRAINT marketplace_orders_status_check
  CHECK (status = ANY (ARRAY['pending','paid','shipped','delivered','failed','refunded','canceled']));

CREATE INDEX IF NOT EXISTS marketplace_orders_seller_created_idx
  ON public.marketplace_orders (seller_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.my_seller_earnings()
RETURNS TABLE(awaiting_payment_cents bigint, on_the_way_cents bigint, paid_out_cents bigint)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  WITH mine AS (
    SELECT * FROM public.marketplace_orders WHERE seller_id = (SELECT auth.uid())
  ),
  unpaid_wins AS (
    SELECT round(l.current_bid * 100)::bigint AS gross
    FROM public.listings l
    WHERE l.seller_id = (SELECT auth.uid())
      AND l.type = 'auction' AND l.status = 'sold' AND l.current_bid IS NOT NULL
      AND NOT EXISTS (
        SELECT 1 FROM mine o
        WHERE o.listing_id = l.id AND o.status NOT IN ('canceled','failed')
      )
  )
  SELECT
    COALESCE((SELECT sum(seller_net_cents) FROM mine WHERE status = 'pending'), 0)::bigint
      + COALESCE((SELECT sum(gross - round(gross * 1200 / 10000.0)) FROM unpaid_wins), 0)::bigint,
    COALESCE((SELECT sum(seller_net_cents) FROM mine
              WHERE status IN ('paid','shipped','delivered')
                AND payout_status IN ('pending_release','held','disputed')
                AND refunded_at IS NULL), 0)::bigint,
    COALESCE((SELECT sum(seller_net_cents) FROM mine
              WHERE payout_status = 'released' AND refunded_at IS NULL), 0)::bigint;
$$;

REVOKE EXECUTE ON FUNCTION public.my_seller_earnings() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.my_seller_earnings() TO authenticated, service_role;