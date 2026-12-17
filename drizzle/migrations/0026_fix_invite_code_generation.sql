CREATE OR REPLACE FUNCTION public.generate_invite_code()
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  alphabet text := 'ABCDEFGHJKMNPQRSTVWXYZ23456789';
  _new_code text;
  i int;
BEGIN
  LOOP
    _new_code := '';
    FOR i IN 1..10 LOOP
      _new_code := _new_code || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    END LOOP;
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.invites inv WHERE inv.code = _new_code);
  END LOOP;
  RETURN _new_code;
END $function$;