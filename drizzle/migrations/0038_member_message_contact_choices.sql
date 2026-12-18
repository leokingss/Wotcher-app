ALTER TABLE public.profiles ADD COLUMN message_contact_policy text NOT NULL DEFAULT 'everyone' CHECK (message_contact_policy IN ('everyone','following','followers'));
CREATE OR REPLACE FUNCTION public.can_contact_member(_recipient uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT auth.uid() IS NOT NULL AND _recipient <> auth.uid() AND EXISTS (
 SELECT 1 FROM public.profiles p WHERE p.id = _recipient AND (
 p.message_contact_policy = 'everyone' OR
 (p.message_contact_policy = 'following' AND EXISTS (SELECT 1 FROM public.follows f WHERE f.follower_id = p.id AND f.following_id = auth.uid() AND f.status = 'accepted')) OR
 (p.message_contact_policy = 'followers' AND EXISTS (SELECT 1 FROM public.follows f WHERE f.follower_id = auth.uid() AND f.following_id = p.id AND f.status = 'accepted'))
 )) AND NOT EXISTS (SELECT 1 FROM public.blocks b WHERE (b.blocker_id = auth.uid() AND b.blocked_id = _recipient) OR (b.blocker_id = _recipient AND b.blocked_id = auth.uid()));
$$;
REVOKE ALL ON FUNCTION public.can_contact_member(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_contact_member(uuid) TO authenticated, service_role;
CREATE OR REPLACE FUNCTION public.can_send_private_message(_cid uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT auth.uid() IS NOT NULL AND EXISTS (SELECT 1 FROM public.conversation_participants WHERE conversation_id = _cid AND user_id = auth.uid())
 AND (SELECT count(*) FROM public.conversation_participants WHERE conversation_id = _cid) = 2
 AND NOT EXISTS (SELECT 1 FROM public.conversation_participants cp WHERE cp.conversation_id = _cid AND cp.user_id <> auth.uid() AND NOT public.can_contact_member(cp.user_id));
$$;
REVOKE ALL ON FUNCTION public.can_send_private_message(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_send_private_message(uuid) TO authenticated, service_role;
CREATE POLICY "recipient contact choices for new messages" ON public.messages AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (sender_id = (SELECT auth.uid()) AND public.can_send_private_message(conversation_id));
CREATE POLICY "recipient contact choices for message edits" ON public.messages AS RESTRICTIVE FOR UPDATE TO authenticated USING (sender_id = (SELECT auth.uid()) AND public.can_send_private_message(conversation_id)) WITH CHECK (sender_id = (SELECT auth.uid()) AND public.can_send_private_message(conversation_id));
CREATE OR REPLACE FUNCTION public.get_or_create_dm(_other uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _me uuid := auth.uid(); _cid uuid;
BEGIN
 IF _me IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;
 IF _other IS NULL OR _other = _me THEN RAISE EXCEPTION 'cannot DM yourself'; END IF;
 IF NOT public.can_contact_member(_other) THEN RAISE EXCEPTION 'This member is not accepting private messages from you.'; END IF;
 SELECT cp.conversation_id INTO _cid FROM public.conversation_participants cp
 WHERE cp.user_id = _me AND EXISTS (SELECT 1 FROM public.conversation_participants other WHERE other.conversation_id = cp.conversation_id AND other.user_id = _other)
 AND (SELECT count(*) FROM public.conversation_participants all_parts WHERE all_parts.conversation_id = cp.conversation_id) = 2 LIMIT 1;
 IF _cid IS NOT NULL THEN RETURN _cid; END IF;
 INSERT INTO public.conversations DEFAULT VALUES RETURNING id INTO _cid;
 INSERT INTO public.conversation_participants (conversation_id, user_id) VALUES (_cid, _me), (_cid, _other);
 RETURN _cid;
END $$;