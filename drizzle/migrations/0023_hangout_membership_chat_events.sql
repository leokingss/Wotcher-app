ALTER TABLE public.live_chat DROP CONSTRAINT IF EXISTS live_chat_kind_check;
ALTER TABLE public.live_chat
  ADD CONSTRAINT live_chat_kind_check
  CHECK (kind IN ('chat', 'bid', 'join', 'leave', 'heart', 'system'));

CREATE OR REPLACE FUNCTION public.record_hangout_membership_chat()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.status = 'approved' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'approved') THEN
    INSERT INTO public.live_chat (room_id, user_id, kind, body)
    VALUES (NEW.room_id, NEW.user_id, 'join', NULL);
  ELSIF TG_OP = 'UPDATE' AND OLD.status = 'approved' AND NEW.status IN ('left', 'removed') THEN
    INSERT INTO public.live_chat (room_id, user_id, kind, body)
    VALUES (NEW.room_id, NEW.user_id, 'leave', NULL);
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.record_hangout_membership_chat() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_record_hangout_membership_chat ON public.live_room_guests;
CREATE TRIGGER trg_record_hangout_membership_chat
AFTER INSERT OR UPDATE OF status ON public.live_room_guests
FOR EACH ROW
EXECUTE FUNCTION public.record_hangout_membership_chat();