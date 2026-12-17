CREATE INDEX IF NOT EXISTS idx_profiles_location_id ON public.profiles (location_id) WHERE location_id IS NOT NULL;

DROP POLICY IF EXISTS "locations readable by all" ON public.locations;
CREATE POLICY "locations readable through visible content" ON public.locations
  FOR SELECT TO anon, authenticated
  USING (
    EXISTS (SELECT 1 FROM public.posts p WHERE p.location_id = locations.id)
    OR EXISTS (SELECT 1 FROM public.videos v WHERE v.location_id = locations.id)
    OR EXISTS (SELECT 1 FROM public.stories s WHERE s.location_id = locations.id)
    OR EXISTS (SELECT 1 FROM public.listings l WHERE l.location_id = locations.id)
    OR EXISTS (SELECT 1 FROM public.profiles pr WHERE pr.location_id = locations.id)
  );

DROP POLICY IF EXISTS live_rooms_public_read ON public.live_rooms;
CREATE POLICY "live_rooms open rooms, host and guests read" ON public.live_rooms
  FOR SELECT TO anon, authenticated
  USING (
    status IN ('scheduled', 'live')
    OR host_id = (SELECT auth.uid())
    OR id IN (SELECT g.room_id FROM public.live_room_guests g WHERE g.user_id = (SELECT auth.uid()))
  );