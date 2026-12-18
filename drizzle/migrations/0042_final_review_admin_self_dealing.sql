DROP POLICY IF EXISTS "admins update payout settings" ON public.payout_settings;
REVOKE INSERT, UPDATE, DELETE ON public.payout_settings FROM authenticated, anon;

ALTER TABLE public.payout_settings
  ADD CONSTRAINT payout_settings_sane_values CHECK (
    hold_days >= 1 AND new_seller_hold_days >= hold_days
    AND high_risk_hold_days >= hold_days AND new_seller_threshold >= 0
  );

CREATE OR REPLACE FUNCTION public.grant_extra_invites(_user_id uuid, _extra integer)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _new int;
BEGIN
  IF NOT has_role(auth.uid(), 'admin'::app_role) THEN RAISE EXCEPTION 'forbidden'; END IF;
  IF _user_id = auth.uid() THEN
    RAISE EXCEPTION 'You cannot give extra invitations to your own account. Ask another staff member.';
  END IF;
  IF _extra IS NULL OR _extra < 1 OR _extra > 100 THEN
    RAISE EXCEPTION 'Extra invitations must be between 1 and 100.';
  END IF;
  UPDATE public.profiles SET invite_allowance = invite_allowance + _extra
  WHERE id = _user_id RETURNING invite_allowance INTO _new;
  IF _new IS NULL THEN RAISE EXCEPTION 'Member not found'; END IF;
  INSERT INTO public.admin_audit_log (actor_id, action, target_type, target_id, notes)
  VALUES (auth.uid(), 'invites.grant_extra', 'user', _user_id, _extra::text);
  RETURN _new;
END $function$;