ALTER TABLE public.notifications
  ADD CONSTRAINT notifications_listing_id_fkey FOREIGN KEY (listing_id) REFERENCES public.listings(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS notifications_listing_id_idx ON public.notifications (listing_id) WHERE listing_id IS NOT NULL;
NOTIFY pgrst, 'reload schema';