ALTER TABLE public.tracks ADD COLUMN is_featured boolean NOT NULL DEFAULT false;
CREATE INDEX tracks_artist_featured_order_idx ON public.tracks (artist_id, is_featured, created_at DESC, id);
COMMENT ON COLUMN public.tracks.is_featured IS 'Artist-selected featured track; existing track ownership and audience policies apply.';