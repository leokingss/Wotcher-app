CREATE TABLE public.buyer_profiles (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  full_name text NOT NULL CHECK (char_length(btrim(full_name)) BETWEEN 2 AND 100),
  email text NOT NULL CHECK (char_length(email) <= 255 AND email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone text NOT NULL CHECK (char_length(btrim(phone)) BETWEEN 6 AND 30),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE ON public.buyer_profiles TO authenticated;
GRANT ALL ON public.buyer_profiles TO service_role;

ALTER TABLE public.buyer_profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "buyers and admins read buyer details" ON public.buyer_profiles
  FOR SELECT TO authenticated
  USING (user_id = (select auth.uid()) OR (select public.has_role((select auth.uid()), 'admin'::public.app_role)));

CREATE POLICY "buyers add own details" ON public.buyer_profiles
  FOR INSERT TO authenticated
  WITH CHECK (user_id = (select auth.uid()));

CREATE POLICY "buyers change own details" ON public.buyer_profiles
  FOR UPDATE TO authenticated
  USING (user_id = (select auth.uid()))
  WITH CHECK (user_id = (select auth.uid()));

CREATE TRIGGER set_buyer_profiles_updated_at BEFORE UPDATE ON public.buyer_profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Verification records are written only through the submit and review functions.
DROP POLICY IF EXISTS "users insert own registration" ON public.bidder_registrations;
DROP POLICY IF EXISTS "users update own pending registration" ON public.bidder_registrations;

CREATE OR REPLACE FUNCTION public.submit_bidder_registration(_declared_cap numeric, _legal_name text, _date_of_birth date, _address_line1 text, _address_line2 text, _city text, _region text, _postal_code text, _country text, _phone text, _id_document_path text, _id_document_back_path text, _proof_of_address_path text, _proof_of_funds_path text, _bank_reference text)
 RETURNS public.bidder_registrations
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  _uid uuid := auth.uid();
  _row public.bidder_registrations;
begin
  if _uid is null then raise exception 'not authenticated'; end if;
  if _declared_cap is null or _declared_cap <= 0 then
    raise exception 'declared_cap must be positive';
  end if;
  -- A member may only attach documents from their own folder.
  if _id_document_path not like _uid::text || '/%'
     or _proof_of_address_path not like _uid::text || '/%'
     or _proof_of_funds_path not like _uid::text || '/%'
     or (_id_document_back_path is not null and _id_document_back_path not like _uid::text || '/%') then
    raise exception 'documents must be your own uploads';
  end if;

  -- Every submission waits for staff review; nothing is approved automatically.
  insert into public.bidder_registrations (
    user_id, status, declared_cap, approved_cap,
    legal_name, date_of_birth,
    address_line1, address_line2, city, region, postal_code, country, phone,
    id_document_path, id_document_back_path, proof_of_address_path,
    proof_of_funds_path, bank_reference,
    reviewed_at, expires_at
  ) values (
    _uid, 'pending'::public.bidder_status, _declared_cap, null,
    _legal_name, _date_of_birth,
    _address_line1, _address_line2, _city, _region, _postal_code, _country, _phone,
    _id_document_path, _id_document_back_path, _proof_of_address_path,
    _proof_of_funds_path, _bank_reference,
    null, null
  )
  on conflict (user_id) do update set
    status = 'pending'::public.bidder_status,
    declared_cap = excluded.declared_cap,
    approved_cap = null,
    legal_name = excluded.legal_name,
    date_of_birth = excluded.date_of_birth,
    address_line1 = excluded.address_line1,
    address_line2 = excluded.address_line2,
    city = excluded.city,
    region = excluded.region,
    postal_code = excluded.postal_code,
    country = excluded.country,
    phone = excluded.phone,
    id_document_path = excluded.id_document_path,
    id_document_back_path = excluded.id_document_back_path,
    proof_of_address_path = excluded.proof_of_address_path,
    proof_of_funds_path = excluded.proof_of_funds_path,
    bank_reference = excluded.bank_reference,
    reviewer_id = null,
    reviewed_at = null,
    expires_at = null,
    reviewer_notes = null,
    updated_at = now()
  returning * into _row;

  return _row;
end;
$function$;

CREATE OR REPLACE FUNCTION public.review_bidder_registration(_registration_id uuid, _approve boolean, _approved_cap numeric, _notes text)
 RETURNS public.bidder_registrations
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  _uid uuid := auth.uid();
  _row public.bidder_registrations;
  _cap numeric;
begin
  if _uid is null or not public.has_role(_uid, 'admin'::public.app_role) then
    raise exception 'only admins can review verification';
  end if;
  select * into _row from public.bidder_registrations where id = _registration_id for update;
  if not found then raise exception 'verification not found'; end if;
  if _row.user_id = _uid then raise exception 'you cannot review your own verification'; end if;

  if _approve then
    _cap := coalesce(_approved_cap, _row.declared_cap);
    if _cap <= 0 then raise exception 'spending limit must be above zero'; end if;
    update public.bidder_registrations set
      status = 'approved'::public.bidder_status,
      approved_cap = _cap,
      reviewer_id = _uid,
      reviewer_notes = nullif(btrim(coalesce(_notes, '')), ''),
      reviewed_at = now(),
      expires_at = now() + interval '12 months'
    where id = _registration_id returning * into _row;
  else
    if nullif(btrim(coalesce(_notes, '')), '') is null then
      raise exception 'give the member a reason';
    end if;
    update public.bidder_registrations set
      status = 'rejected'::public.bidder_status,
      approved_cap = null,
      reviewer_id = _uid,
      reviewer_notes = btrim(_notes),
      reviewed_at = now(),
      expires_at = null
    where id = _registration_id returning * into _row;
  end if;
  return _row;
end;
$function$;

REVOKE EXECUTE ON FUNCTION public.review_bidder_registration(uuid, boolean, numeric, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.review_bidder_registration(uuid, boolean, numeric, text) TO authenticated, service_role;