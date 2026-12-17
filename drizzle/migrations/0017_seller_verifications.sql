CREATE TABLE public.seller_verifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','revoked')),
  legal_name text NOT NULL,
  date_of_birth date NOT NULL,
  address_line1 text NOT NULL,
  address_line2 text,
  city text NOT NULL,
  region text,
  postal_code text NOT NULL,
  country text NOT NULL,
  phone text NOT NULL,
  id_document_path text NOT NULL,
  id_document_back_path text,
  proof_of_address_path text NOT NULL,
  reviewer_id uuid,
  reviewer_notes text,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX seller_verifications_status_idx ON public.seller_verifications (status, updated_at);

GRANT SELECT ON public.seller_verifications TO authenticated;
GRANT ALL ON public.seller_verifications TO service_role;
ALTER TABLE public.seller_verifications ENABLE ROW LEVEL SECURITY;

-- Members read their own row and admins read all. Nobody writes directly:
-- rows change only through the two functions below.
CREATE POLICY "own row or admin reads seller verification" ON public.seller_verifications
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR (SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)));

CREATE OR REPLACE FUNCTION public.submit_seller_verification(
  _legal_name text, _date_of_birth date, _address_line1 text, _address_line2 text,
  _city text, _region text, _postal_code text, _country text, _phone text,
  _id_document_path text, _id_document_back_path text, _proof_of_address_path text
) RETURNS public.seller_verifications
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _uid uuid := auth.uid();
  _row public.seller_verifications;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;
  IF length(btrim(coalesce(_legal_name, ''))) < 2 OR length(_legal_name) > 100 THEN RAISE EXCEPTION 'enter your legal name'; END IF;
  IF _date_of_birth IS NULL OR _date_of_birth > (current_date - interval '18 years') THEN
    RAISE EXCEPTION 'sellers must be 18 or older';
  END IF;
  IF btrim(coalesce(_address_line1, '')) = '' OR btrim(coalesce(_city, '')) = ''
     OR btrim(coalesce(_postal_code, '')) = '' OR btrim(coalesce(_country, '')) = ''
     OR btrim(coalesce(_phone, '')) = '' THEN
    RAISE EXCEPTION 'address and phone are required';
  END IF;
  -- A member may only attach documents from their own folder.
  IF coalesce(_id_document_path, '') NOT LIKE _uid::text || '/%'
     OR coalesce(_proof_of_address_path, '') NOT LIKE _uid::text || '/%'
     OR (_id_document_back_path IS NOT NULL AND _id_document_back_path NOT LIKE _uid::text || '/%') THEN
    RAISE EXCEPTION 'documents must be your own uploads';
  END IF;

  -- Every submission waits for staff review; sending again resets any approval.
  INSERT INTO public.seller_verifications (
    user_id, status, legal_name, date_of_birth, address_line1, address_line2, city, region,
    postal_code, country, phone, id_document_path, id_document_back_path, proof_of_address_path
  ) VALUES (
    _uid, 'pending', btrim(_legal_name), _date_of_birth, btrim(_address_line1), nullif(btrim(coalesce(_address_line2, '')), ''),
    btrim(_city), nullif(btrim(coalesce(_region, '')), ''), btrim(_postal_code), btrim(_country), btrim(_phone),
    _id_document_path, _id_document_back_path, _proof_of_address_path
  )
  ON CONFLICT (user_id) DO UPDATE SET
    status = 'pending',
    legal_name = excluded.legal_name, date_of_birth = excluded.date_of_birth,
    address_line1 = excluded.address_line1, address_line2 = excluded.address_line2,
    city = excluded.city, region = excluded.region, postal_code = excluded.postal_code,
    country = excluded.country, phone = excluded.phone,
    id_document_path = excluded.id_document_path, id_document_back_path = excluded.id_document_back_path,
    proof_of_address_path = excluded.proof_of_address_path,
    reviewer_id = NULL, reviewer_notes = NULL, reviewed_at = NULL, updated_at = now()
  RETURNING * INTO _row;
  RETURN _row;
END $$;

CREATE OR REPLACE FUNCTION public.review_seller_verification(_verification_id uuid, _approve boolean, _notes text)
RETURNS public.seller_verifications
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _uid uuid := auth.uid();
  _row public.seller_verifications;
BEGIN
  IF _uid IS NULL OR NOT public.has_role(_uid, 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'only admins can review verification';
  END IF;
  SELECT * INTO _row FROM public.seller_verifications WHERE id = _verification_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'verification not found'; END IF;
  IF _row.user_id = _uid THEN RAISE EXCEPTION 'you cannot review your own verification'; END IF;
  IF NOT _approve AND nullif(btrim(coalesce(_notes, '')), '') IS NULL THEN
    RAISE EXCEPTION 'give the member a reason';
  END IF;
  UPDATE public.seller_verifications SET
    status = CASE WHEN _approve THEN 'approved' ELSE 'rejected' END,
    reviewer_id = _uid,
    reviewer_notes = nullif(btrim(coalesce(_notes, '')), ''),
    reviewed_at = now(),
    updated_at = now()
  WHERE id = _verification_id RETURNING * INTO _row;
  RETURN _row;
END $$;

-- Who may put an item up for sale: an approved seller, or one with a working
-- payout account, and never a suspended seller.
CREATE OR REPLACE FUNCTION public.can_list_items(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT NOT public.is_seller_suspended(_user_id) AND (
    EXISTS (SELECT 1 FROM public.seller_verifications v WHERE v.user_id = _user_id AND v.status = 'approved')
    OR EXISTS (SELECT 1 FROM public.seller_stripe_accounts a WHERE a.user_id = _user_id AND a.charges_enabled)
  );
$$;

REVOKE EXECUTE ON FUNCTION public.submit_seller_verification(text, date, text, text, text, text, text, text, text, text, text, text) FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.review_seller_verification(uuid, boolean, text) FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.can_list_items(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.submit_seller_verification(text, date, text, text, text, text, text, text, text, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.review_seller_verification(uuid, boolean, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_list_items(uuid) TO authenticated, service_role;

-- The listing rule now holds in the database, not only on the listing form.
DROP POLICY "sellers insert own listings" ON public.listings;
CREATE POLICY "sellers insert own listings" ON public.listings
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = seller_id AND (SELECT public.can_list_items((SELECT auth.uid()))));