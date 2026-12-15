-- Private / public profiles, Instagram-style.
ALTER TABLE public.profiles ADD COLUMN is_private boolean NOT NULL DEFAULT false;
ALTER TABLE public.follows ADD COLUMN status text NOT NULL DEFAULT 'accepted'
  CONSTRAINT follows_status_check CHECK (status IN ('accepted', 'pending'));
CREATE INDEX IF NOT EXISTS follows_following_id_idx ON public.follows (following_id, status);

-- The ids the caller follows with approval. Used by policies so that the
-- follows policy never has to read follows itself.
CREATE FUNCTION public.my_accepted_following()
RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT following_id FROM public.follows
  WHERE follower_id = auth.uid() AND status = 'accepted'
$$;
REVOKE EXECUTE ON FUNCTION public.my_accepted_following() FROM public;
GRANT EXECUTE ON FUNCTION public.my_accepted_following() TO anon, authenticated, service_role;

-- Counts stay visible on a private profile even though the lists are hidden.
CREATE FUNCTION public.profile_follow_counts(_user_id uuid)
RETURNS TABLE(followers bigint, following bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT
    (SELECT count(*) FROM public.follows WHERE following_id = _user_id AND status = 'accepted'),
    (SELECT count(*) FROM public.follows WHERE follower_id = _user_id AND status = 'accepted')
$$;
REVOKE EXECUTE ON FUNCTION public.profile_follow_counts(uuid) FROM public;
GRANT EXECUTE ON FUNCTION public.profile_follow_counts(uuid) TO anon, authenticated, service_role;

-- A follow of a private profile starts as a request; the follower cannot choose the status.
CREATE FUNCTION public.set_follow_status()
RETURNS trigger LANGUAGE plpgsql SET search_path = public
AS $$
BEGIN
  NEW.status := CASE
    WHEN (SELECT is_private FROM public.profiles WHERE id = NEW.following_id) THEN 'pending'
    ELSE 'accepted'
  END;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_set_follow_status BEFORE INSERT ON public.follows
  FOR EACH ROW EXECUTE FUNCTION public.set_follow_status();

-- Going public approves every waiting request.
CREATE FUNCTION public.approve_requests_on_public()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF OLD.is_private AND NOT NEW.is_private THEN
    UPDATE public.follows SET status = 'accepted'
    WHERE following_id = NEW.id AND status = 'pending';
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.approve_requests_on_public() FROM public, anon, authenticated;
CREATE TRIGGER trg_approve_requests_on_public AFTER UPDATE OF is_private ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.approve_requests_on_public();

-- follows: the two people involved always see the row; everyone else sees approved
-- follows of profiles they are allowed to view.
DROP POLICY IF EXISTS "follows readable by all" ON public.follows;
CREATE POLICY "follows readable when a side is visible" ON public.follows
  FOR SELECT TO public
  USING (
    follower_id = (select auth.uid())
    OR following_id = (select auth.uid())
    OR (status = 'accepted' AND (
      EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = follows.following_id AND NOT p.is_private)
      OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = follows.follower_id AND NOT p.is_private)
      OR following_id IN (SELECT public.my_accepted_following())
      OR follower_id IN (SELECT public.my_accepted_following())
    ))
  );

-- The followed person approves a request (status only) and can remove a follower or decline.
REVOKE UPDATE ON public.follows FROM anon, authenticated;
GRANT UPDATE (status) ON public.follows TO authenticated;
CREATE POLICY "members approve their follow requests" ON public.follows
  FOR UPDATE TO authenticated
  USING (following_id = (select auth.uid()))
  WITH CHECK (following_id = (select auth.uid()));
DROP POLICY IF EXISTS "users delete own follows" ON public.follows;
CREATE POLICY "either side removes a follow" ON public.follows
  FOR DELETE TO authenticated
  USING (follower_id = (select auth.uid()) OR following_id = (select auth.uid()));

-- Content: visible when the owner is the viewer, the owner's profile is public,
-- or the viewer is an approved follower.
DROP POLICY IF EXISTS "posts readable by all" ON public.posts;
CREATE POLICY "posts readable when profile is visible" ON public.posts
  FOR SELECT TO public
  USING (
    user_id = (select auth.uid())
    OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = posts.user_id AND NOT p.is_private)
    OR user_id IN (SELECT public.my_accepted_following())
  );

DROP POLICY IF EXISTS "comments readable by all" ON public.comments;
CREATE POLICY "comments readable when their post is visible" ON public.comments
  FOR SELECT TO public
  USING (
    user_id = (select auth.uid())
    OR post_id IS NULL
    OR EXISTS (SELECT 1 FROM public.posts p WHERE p.id = comments.post_id)
  );

DROP POLICY IF EXISTS "listings readable by all" ON public.listings;
CREATE POLICY "listings readable when seller is visible" ON public.listings
  FOR SELECT TO public
  USING (
    seller_id = (select auth.uid())
    OR current_bidder_id = (select auth.uid())
    OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = listings.seller_id AND NOT p.is_private)
    OR seller_id IN (SELECT public.my_accepted_following())
  );

DROP POLICY IF EXISTS "track saves readable by all" ON public.track_saves;
CREATE POLICY "track saves readable when profile is visible" ON public.track_saves
  FOR SELECT TO public
  USING (
    user_id = (select auth.uid())
    OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = track_saves.user_id AND NOT p.is_private)
    OR user_id IN (SELECT public.my_accepted_following())
  );

DROP POLICY IF EXISTS "Highlight items are viewable by everyone" ON public.story_highlight_items;
CREATE POLICY "highlight items readable when profile is visible" ON public.story_highlight_items
  FOR SELECT TO public
  USING (
    user_id = (select auth.uid())
    OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = story_highlight_items.user_id AND NOT p.is_private)
    OR user_id IN (SELECT public.my_accepted_following())
  );

DROP POLICY IF EXISTS "Highlights are viewable by everyone" ON public.story_highlights;
CREATE POLICY "highlights readable when profile is visible" ON public.story_highlights
  FOR SELECT TO public
  USING (
    user_id = (select auth.uid())
    OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = story_highlights.user_id AND NOT p.is_private)
    OR user_id IN (SELECT public.my_accepted_following())
  );

DROP POLICY IF EXISTS "tracks readable by all" ON public.tracks;
CREATE POLICY "tracks readable when artist is visible" ON public.tracks
  FOR SELECT TO public
  USING (
    artist_id = (select auth.uid())
    OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = tracks.artist_id AND NOT p.is_private)
    OR artist_id IN (SELECT public.my_accepted_following())
  );

DROP POLICY IF EXISTS "videos readable by all" ON public.videos;
CREATE POLICY "videos readable when artist is visible" ON public.videos
  FOR SELECT TO public
  USING (
    artist_id = (select auth.uid())
    OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = videos.artist_id AND NOT p.is_private)
    OR artist_id IN (SELECT public.my_accepted_following())
  );