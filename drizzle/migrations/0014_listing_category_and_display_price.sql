ALTER TABLE public.listings
  ADD COLUMN category text NOT NULL DEFAULT 'other'
    CONSTRAINT listings_category_check CHECK (category IN ('clothing','shoes','watches','glasses','jewelry','paintings','furniture','books','tech','beauty','other')),
  ADD COLUMN display_price numeric GENERATED ALWAYS AS (COALESCE(price, current_bid, starting_bid)) STORED;

UPDATE public.listings SET category = CASE
  WHEN title ~* '(painting|canvas|portrait|drawing|sketch|watercolor)' THEN 'paintings'
  WHEN title ~* '(casio|phone|laptop|camera|tablet|console|headphone|speaker|synth)' THEN 'tech'
  WHEN title ~* '(watch|rolex|omega|chronograph)' THEN 'watches'
  WHEN title ~* '(shoe|sneaker|boot|sandal|trainer)' THEN 'shoes'
  WHEN title ~* '(shirt|jacket|coat|dress|jeans|hoodie|sweater)' THEN 'clothing'
  WHEN title ~* '(book|novel|magazine|comic)' THEN 'books'
  ELSE 'other' END
WHERE category = 'other';

CREATE INDEX listings_browse_idx ON public.listings (status, category, display_price);
CREATE INDEX listings_newest_idx ON public.listings (status, created_at DESC, id DESC);

GRANT SELECT (category, display_price) ON public.listings TO anon, authenticated;
GRANT INSERT (category), UPDATE (category) ON public.listings TO authenticated;