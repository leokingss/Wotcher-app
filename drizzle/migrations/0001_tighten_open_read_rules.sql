-- locations: rows are only written by the places-resolve function (service role)
DROP POLICY IF EXISTS "authenticated users can insert locations" ON public.locations;

-- bids: bidder, seller, or anyone signed in while the auction is still running
DROP POLICY IF EXISTS "bids readable by authenticated" ON public.bids;
CREATE POLICY "bids readable by participants or while live" ON public.bids
  FOR SELECT TO authenticated
  USING (
    bidder_id = (select auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.listings l
      WHERE l.id = bids.listing_id
        AND (l.seller_id = (select auth.uid()) OR l.status = 'active'::listing_status)
    )
  );

-- group_buy_members: own membership, or the group buy's creator
DROP POLICY IF EXISTS gbm_auth_read ON public.group_buy_members;
CREATE POLICY gbm_member_or_creator_read ON public.group_buy_members
  FOR SELECT TO authenticated
  USING (
    user_id = (select auth.uid())
    OR group_buy_id IN (SELECT id FROM public.group_buys WHERE creator_id = (select auth.uid()))
  );

-- predict_scores: own score only
DROP POLICY IF EXISTS predict_scores_auth_read ON public.predict_scores;
CREATE POLICY predict_scores_self_read ON public.predict_scores
  FOR SELECT TO authenticated
  USING (user_id = (select auth.uid()));

-- drop_claims: own claims only
DROP POLICY IF EXISTS drop_claims_auth_read ON public.drop_claims;
CREATE POLICY drop_claims_self_read ON public.drop_claims
  FOR SELECT TO authenticated
  USING (user_id = (select auth.uid()));

-- drops: creator, free drops, drops gone public, followers-only drops for followers, or drops the member claimed
DROP POLICY IF EXISTS drops_public_read ON public.drops;
CREATE POLICY drops_scoped_read ON public.drops
  FOR SELECT TO public
  USING (
    creator_id = (select auth.uid())
    OR access = 'free'
    OR (public_at IS NOT NULL AND public_at <= now())
    OR (access = 'followers' AND EXISTS (
      SELECT 1 FROM public.follows f
      WHERE f.following_id = drops.creator_id AND f.follower_id = (select auth.uid())
    ))
    OR EXISTS (
      SELECT 1 FROM public.drop_claims c
      WHERE c.drop_id = drops.id AND c.user_id = (select auth.uid())
    )
  );

-- video_saves: own saves only
DROP POLICY IF EXISTS "video saves readable by all" ON public.video_saves;
CREATE POLICY "users read own video saves" ON public.video_saves
  FOR SELECT TO authenticated
  USING (user_id = (select auth.uid()));

-- red_packets: creator, public packets, followers-only packets for followers, group packets for the creator's group circle
DROP POLICY IF EXISTS rp_public_read ON public.red_packets;
CREATE POLICY rp_audience_read ON public.red_packets
  FOR SELECT TO public
  USING (
    creator_id = (select auth.uid())
    OR audience = 'public'
    OR (audience = 'followers' AND EXISTS (
      SELECT 1 FROM public.follows f
      WHERE f.following_id = red_packets.creator_id AND f.follower_id = (select auth.uid())
    ))
    OR (audience = 'group' AND EXISTS (
      SELECT 1 FROM public.circle_members cm
      WHERE cm.owner_id = red_packets.creator_id
        AND cm.member_id = (select auth.uid())
        AND cm.circle = 'groups'::friend_circle
    ))
  );

-- packet_shares: the share a member claimed, or all shares of the creator's own packet
DROP POLICY IF EXISTS ps_auth_read ON public.packet_shares;
CREATE POLICY ps_claimer_or_creator_read ON public.packet_shares
  FOR SELECT TO authenticated
  USING (
    claimed_by = (select auth.uid())
    OR packet_id IN (SELECT id FROM public.red_packets WHERE creator_id = (select auth.uid()))
  );

-- live_chat: own messages, the host, or anyone signed in while the room is live
DROP POLICY IF EXISTS live_chat_auth_read ON public.live_chat;
CREATE POLICY live_chat_room_read ON public.live_chat
  FOR SELECT TO authenticated
  USING (
    user_id = (select auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.live_rooms r
      WHERE r.id = live_chat.room_id
        AND (r.is_live OR r.host_id = (select auth.uid()))
    )
  );