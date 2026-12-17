DROP POLICY IF EXISTS gb_public_read ON public.group_buys;
CREATE POLICY "group buys readable when item is visible" ON public.group_buys
  FOR SELECT TO anon, authenticated
  USING (creator_id = (SELECT auth.uid()) OR EXISTS (SELECT 1 FROM public.listings l WHERE l.id = group_buys.listing_id));