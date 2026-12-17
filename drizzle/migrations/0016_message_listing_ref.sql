ALTER TABLE public.messages ADD COLUMN listing_ref jsonb;
ALTER TABLE public.messages ADD CONSTRAINT messages_listing_ref_shape CHECK (
  listing_ref IS NULL OR (
    jsonb_typeof(listing_ref) = 'object'
    AND listing_ref ? 'listing_id'
    AND pg_column_size(listing_ref) <= 1000
  )
);
COMMENT ON COLUMN public.messages.listing_ref IS 'Item the message is about: {listing_id, title, price_label}. A snapshot, so the chat stays readable after the item is gone.';