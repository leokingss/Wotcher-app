DROP POLICY IF EXISTS "see own request, room guests, or as host" ON public.live_room_guests;
CREATE POLICY "see own request, open room guests, or as host" ON public.live_room_guests
  FOR SELECT TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR (status = 'approved' AND room_id IN (SELECT r.id FROM public.live_rooms r WHERE r.status IN ('scheduled', 'live')))
    OR public.is_hangout_host(room_id, (SELECT auth.uid()))
  );