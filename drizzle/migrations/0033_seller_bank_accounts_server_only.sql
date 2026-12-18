DROP POLICY IF EXISTS "users insert own connect account" ON public.seller_stripe_accounts;
REVOKE INSERT, UPDATE, DELETE ON public.seller_stripe_accounts FROM authenticated, anon;