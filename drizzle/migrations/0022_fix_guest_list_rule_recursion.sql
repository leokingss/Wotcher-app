CREATE OR REPLACE FUNCTION public.is_hangout_open(_room uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.live_rooms WHERE id = _room AND status IN ('scheduled', 'live'))
$$;
REVOKE EXECUTE ON FUNCTION public.is_hangout_open(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.is_hangout_open(uuid) TO authenticated, service_role;

DROP POLICY IF EXISTS "see own request, open room guests, or as host" ON public.live_room_guests;
CREATE POLICY "see own request, open room guests, or as host" ON public.live_room_guests
  FOR SELECT TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR (status = 'approved' AND public.is_hangout_open(room_id))
    OR public.is_hangout_host(room_id, (SELECT auth.uid()))
  );