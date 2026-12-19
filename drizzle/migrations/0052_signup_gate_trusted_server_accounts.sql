-- Accounts created by the app's own trusted server access (never by a visitor) carry a mark that
-- sign-up forms cannot set; they skip the invitation check.
CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare _why text;
begin
  if coalesce(new.raw_app_meta_data->>'admitted_by_server', '') <> 'true' then
    _why := public.signup_refusal(new.email);
    if _why is not null then
      raise exception 'signup_refused:%', _why;
    end if;
  end if;
  insert into public.profiles (id, username, display_name, avatar_url)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'username', split_part(new.email, '@', 1) || '_' || substr(new.id::text,1,4)),
    coalesce(new.raw_user_meta_data->>'display_name', new.raw_user_meta_data->>'full_name', split_part(new.email,'@',1)),
    new.raw_user_meta_data->>'avatar_url'
  )
  on conflict (id) do nothing;
  return new;
end;
$function$;

DROP POLICY "staff read signup gate" ON public.signup_gate;
CREATE POLICY "staff read signup gate" ON public.signup_gate
  FOR SELECT TO authenticated USING ((select public.is_staff((select auth.uid()))));