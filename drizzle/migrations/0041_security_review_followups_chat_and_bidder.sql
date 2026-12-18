-- 1. A member may only mark their own chat as read; they can no longer move themselves into another chat.
REVOKE UPDATE ON public.conversation_participants FROM anon, authenticated;
GRANT UPDATE (last_read_at) ON public.conversation_participants TO authenticated;
DROP POLICY IF EXISTS "users update own participation" ON public.conversation_participants;
CREATE POLICY "users update own participation" ON public.conversation_participants
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- 2. Staff change bidder verification only through the audited review step (which refuses self-review).
DROP POLICY IF EXISTS "admins manage registrations" ON public.bidder_registrations;

-- 3. Block status is answered only for a chat the caller takes part in.
CREATE OR REPLACE FUNCTION public.is_dm_blocked(_cid uuid, _uid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT _uid = auth.uid()
    AND EXISTS (SELECT 1 FROM public.conversation_participants me WHERE me.conversation_id = _cid AND me.user_id = _uid)
    AND (SELECT COUNT(*) FROM public.conversation_participants WHERE conversation_id = _cid) = 2
    AND EXISTS (
      SELECT 1
      FROM public.conversation_participants cp
      JOIN public.blocks b
        ON (b.blocker_id = cp.user_id AND b.blocked_id = _uid)
        OR (b.blocker_id = _uid AND b.blocked_id = cp.user_id)
      WHERE cp.conversation_id = _cid AND cp.user_id <> _uid
    );
$function$;