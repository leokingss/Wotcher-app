DROP POLICY IF EXISTS "reactions readable by all" ON public.post_reactions;
CREATE POLICY "post reactions readable on visible posts" ON public.post_reactions
  FOR SELECT TO anon, authenticated
  USING (user_id = (SELECT auth.uid()) OR EXISTS (SELECT 1 FROM public.posts p WHERE p.id = post_reactions.post_id));

DROP POLICY IF EXISTS "comment reactions readable by all" ON public.comment_reactions;
CREATE POLICY "comment reactions readable on visible comments" ON public.comment_reactions
  FOR SELECT TO anon, authenticated
  USING (user_id = (SELECT auth.uid()) OR EXISTS (SELECT 1 FROM public.comments c WHERE c.id = comment_reactions.comment_id));

DROP POLICY IF EXISTS "reviews readable by all" ON public.seller_reviews;
CREATE POLICY "reviews readable when seller is visible" ON public.seller_reviews
  FOR SELECT TO anon, authenticated
  USING (
    buyer_id = (SELECT auth.uid())
    OR seller_id = (SELECT auth.uid())
    OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = seller_reviews.seller_id)
  );

DROP POLICY IF EXISTS "anyone reads payout settings" ON public.payout_settings;
CREATE POLICY "staff read payout settings" ON public.payout_settings
  FOR SELECT TO authenticated
  USING ((SELECT public.is_staff((SELECT auth.uid()))));

DROP POLICY IF EXISTS "public read avatars" ON storage.objects;
CREATE POLICY "owners list own avatars" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'avatars' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);

DROP POLICY IF EXISTS "Voice notes are publicly readable" ON storage.objects;
CREATE POLICY "owners list own voice notes" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'voice-notes' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);