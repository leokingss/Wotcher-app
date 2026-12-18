CREATE OR REPLACE FUNCTION public.guard_profile_privileged_fields()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  -- Server jobs and the payments connection may set these; admins may set
  -- them for other members, never for their own account.
  IF auth.uid() IS NULL OR auth.jwt() ->> 'role' = 'service_role'
     OR (public.has_role(auth.uid(), 'admin'::app_role) AND NEW.id IS DISTINCT FROM auth.uid()) THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.invite_allowance := LEAST(COALESCE(NEW.invite_allowance, 17), 17);
    NEW.subscription_tier := 'free';
    NEW.subscription_status := NULL;
    NEW.subscription_period_end := NULL;
  ELSE
    NEW.invite_allowance := OLD.invite_allowance;
    NEW.subscription_tier := OLD.subscription_tier;
    NEW.subscription_status := OLD.subscription_status;
    NEW.subscription_period_end := OLD.subscription_period_end;
  END IF;
  RETURN NEW;
END $function$;
REVOKE EXECUTE ON FUNCTION public.guard_profile_privileged_fields() FROM PUBLIC, anon, authenticated;