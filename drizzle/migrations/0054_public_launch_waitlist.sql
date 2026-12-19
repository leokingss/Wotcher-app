CREATE TABLE public.launch_waitlist (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 email text NOT NULL UNIQUE CHECK (email = lower(trim(email)) AND length(email) <= 254),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX launch_waitlist_created_id_idx ON public.launch_waitlist (created_at DESC, id DESC);
GRANT SELECT ON public.launch_waitlist TO authenticated;
GRANT ALL ON public.launch_waitlist TO service_role;
ALTER TABLE public.launch_waitlist ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read launch waiting list" ON public.launch_waitlist FOR SELECT TO authenticated USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)));