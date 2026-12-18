DROP POLICY "users insert own participation" ON public.conversation_participants;
REVOKE INSERT ON public.conversation_participants FROM authenticated, anon;

CREATE OR REPLACE FUNCTION public.is_hangout_participant(_room uuid, _user uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
 SELECT (
   auth.jwt() ->> 'role' = 'service_role'
   OR auth.uid() = _user
   OR EXISTS (SELECT 1 FROM public.live_rooms WHERE id = _room AND host_id = auth.uid() AND status = 'live')
   OR EXISTS (SELECT 1 FROM public.live_room_guests g JOIN public.live_rooms r ON r.id=g.room_id WHERE g.room_id=_room AND g.user_id=auth.uid() AND g.status='approved' AND r.status='live')
 ) AND (
   EXISTS (SELECT 1 FROM public.live_rooms WHERE id=_room AND host_id=_user AND status='live')
   OR EXISTS (SELECT 1 FROM public.live_room_guests g JOIN public.live_rooms r ON r.id=g.room_id WHERE g.room_id=_room AND g.user_id=_user AND g.status='approved' AND r.status='live')
 );
$$;

CREATE OR REPLACE FUNCTION public.can_view_list(_list uuid, _viewer uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
 SELECT EXISTS (
  SELECT 1 FROM public.saved_lists l WHERE l.id=_list AND (
   l.visibility='public'
   OR ((auth.uid()=_viewer OR auth.jwt()->>'role'='service_role') AND (
    l.owner_id=_viewer OR (l.visibility='shared' AND EXISTS (SELECT 1 FROM public.saved_list_members m WHERE m.list_id=l.id AND m.user_id=_viewer))
   ))
  )
 );
$$;

DROP POLICY "actors insert notifications: self-only" ON public.notifications;
REVOKE INSERT ON public.notifications FROM authenticated, anon;
REVOKE UPDATE ON public.notifications FROM authenticated, anon;
GRANT UPDATE (read) ON public.notifications TO authenticated;
REVOKE ALL ON FUNCTION public.send_notification_email() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.set_listening_playback(uuid,uuid,boolean,numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_listening_playback(uuid,uuid,boolean,numeric) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.consume_claimed_invite() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.consume_claimed_invite() TO authenticated, service_role;