ALTER TABLE public.posts  ADD COLUMN audience_circle public.friend_circle;
ALTER TABLE public.tracks ADD COLUMN audience_circle public.friend_circle;
ALTER TABLE public.videos ADD COLUMN audience_circle public.friend_circle;

CREATE INDEX IF NOT EXISTS circle_members_lookup_idx ON public.circle_members (owner_id, member_id, circle);

CREATE POLICY "posts respect chosen audience" ON public.posts AS RESTRICTIVE FOR SELECT TO public
USING (
  audience_circle IS NULL
  OR user_id = (SELECT auth.uid())
  OR ((SELECT auth.uid()) IS NOT NULL AND public.is_in_circle(user_id, (SELECT auth.uid()), audience_circle))
);

CREATE POLICY "tracks respect chosen audience" ON public.tracks AS RESTRICTIVE FOR SELECT TO public
USING (
  audience_circle IS NULL
  OR artist_id = (SELECT auth.uid())
  OR ((SELECT auth.uid()) IS NOT NULL AND public.is_in_circle(artist_id, (SELECT auth.uid()), audience_circle))
);

CREATE POLICY "videos respect chosen audience" ON public.videos AS RESTRICTIVE FOR SELECT TO public
USING (
  audience_circle IS NULL
  OR artist_id = (SELECT auth.uid())
  OR ((SELECT auth.uid()) IS NOT NULL AND public.is_in_circle(artist_id, (SELECT auth.uid()), audience_circle))
);

CREATE POLICY "listings follow their post audience" ON public.listings AS RESTRICTIVE FOR SELECT TO public
USING (
  post_id IS NULL
  OR seller_id = (SELECT auth.uid())
  OR EXISTS (SELECT 1 FROM public.posts p WHERE p.id = listings.post_id)
  OR id IN (SELECT o.listing_id FROM public.marketplace_orders o WHERE o.buyer_id = (SELECT auth.uid()))
);