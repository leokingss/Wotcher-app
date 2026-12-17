CREATE POLICY "live_rooms auction room opens on the host's own running auction"
ON public.live_rooms AS RESTRICTIVE FOR INSERT TO authenticated
WITH CHECK (
  (kind <> 'auction' AND listing_id IS NULL)
  OR (kind = 'auction' AND EXISTS (
    SELECT 1 FROM public.listings l
    WHERE l.id = live_rooms.listing_id
      AND l.seller_id = (SELECT auth.uid())
      AND l.type = 'auction'
      AND l.status = 'active'
      AND (l.ends_at IS NULL OR l.ends_at > now())
  ))
);

CREATE POLICY "live_rooms room keeps to the host's own auction"
ON public.live_rooms AS RESTRICTIVE FOR UPDATE TO authenticated
USING (true)
WITH CHECK (
  listing_id IS NULL
  OR EXISTS (
    SELECT 1 FROM public.listings l
    WHERE l.id = live_rooms.listing_id
      AND l.seller_id = (SELECT auth.uid())
      AND l.type = 'auction'
  )
);

CREATE UNIQUE INDEX live_rooms_one_live_room_per_listing
ON public.live_rooms (listing_id)
WHERE listing_id IS NOT NULL AND status = 'live';