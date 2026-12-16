-- Restrict raw private profiles; a narrowly projected directory below supplies
-- only their identity and counts to outsiders.
DROP POLICY IF EXISTS "profiles readable by all" ON public.profiles;
CREATE POLICY "profiles readable according to privacy" ON public.profiles
FOR SELECT TO anon, authenticated USING (
  NOT is_private OR id = (select auth.uid())
  OR id IN (SELECT public.my_accepted_following())
);

CREATE VIEW public.profile_directory AS
SELECT id, username, display_name, avatar_url, is_private,
  CASE WHEN NOT is_private OR id = auth.uid() OR id IN (SELECT public.my_accepted_following()) THEN bio ELSE NULL END AS bio,
  CASE WHEN NOT is_private OR id = auth.uid() OR id IN (SELECT public.my_accepted_following()) THEN account_type ELSE NULL END AS account_type
FROM public.profiles;
GRANT SELECT ON public.profile_directory TO anon, authenticated, service_role;

-- The trigger must read the target's privacy even if its raw profile is hidden.
ALTER FUNCTION public.set_follow_status() SECURITY DEFINER;
REVOKE EXECUTE ON FUNCTION public.set_follow_status() FROM public, anon, authenticated;

-- Never expose a private member's relationships just because the other party
-- is public. Approved lists are served by the scoped function below.
DROP POLICY IF EXISTS "follows readable when a side is visible" ON public.follows;
CREATE POLICY "follows readable to participants or visible profiles" ON public.follows
FOR SELECT TO anon, authenticated USING (
  follower_id = (select auth.uid()) OR following_id = (select auth.uid())
  OR (status = 'accepted'
    AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = follows.follower_id)
    AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = follows.following_id))
);

CREATE FUNCTION public.profile_follow_list(_user_id uuid, _type text)
RETURNS TABLE(id uuid, username text, display_name text, avatar_url text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT p.id, p.username, p.display_name, p.avatar_url
 FROM public.follows f JOIN public.profiles p
 ON p.id = CASE WHEN _type = 'followers' THEN f.follower_id ELSE f.following_id END
 WHERE _type IN ('followers','following') AND f.status = 'accepted'
 AND CASE WHEN _type = 'followers' THEN f.following_id ELSE f.follower_id END = _user_id
 AND EXISTS (
  SELECT 1 FROM public.profiles target WHERE target.id = _user_id AND
  (NOT target.is_private OR target.id = auth.uid() OR target.id IN (SELECT public.my_accepted_following()))
 )
 ORDER BY f.created_at DESC, p.id
 LIMIT 100
$$;
REVOKE EXECUTE ON FUNCTION public.profile_follow_list(uuid,text) FROM public;
GRANT EXECUTE ON FUNCTION public.profile_follow_list(uuid,text) TO anon, authenticated, service_role;

-- Parent content rules apply to all comment types, not just photo posts.
DROP POLICY IF EXISTS "comments readable when their post is visible" ON public.comments;
CREATE POLICY "comments readable on visible content" ON public.comments
FOR SELECT TO anon, authenticated USING (
 user_id = (select auth.uid())
 OR EXISTS (SELECT 1 FROM public.posts p WHERE p.id = comments.post_id)
 OR EXISTS (SELECT 1 FROM public.tracks t WHERE t.id = comments.track_id)
 OR EXISTS (SELECT 1 FROM public.videos v WHERE v.id = comments.video_id)
);

-- A claim by a viewer does not make another person's private listing public.
DROP POLICY IF EXISTS "listings readable when seller is visible" ON public.listings;
CREATE POLICY "listings readable when seller is visible" ON public.listings
FOR SELECT TO anon, authenticated USING (
 seller_id = (select auth.uid())
 OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = listings.seller_id AND NOT p.is_private)
 OR seller_id IN (SELECT public.my_accepted_following())
 OR id IN (SELECT listing_id FROM public.marketplace_orders WHERE buyer_id = (select auth.uid()))
);
