CREATE TABLE public.user_interests (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  interests text NOT NULL CHECK (char_length(interests) BETWEEN 1 AND 600),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_interests TO authenticated;
GRANT ALL ON public.user_interests TO service_role;
ALTER TABLE public.user_interests ENABLE ROW LEVEL SECURITY;
CREATE POLICY "users read own interests" ON public.user_interests FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "users insert own interests" ON public.user_interests FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "users update own interests" ON public.user_interests FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "users delete own interests" ON public.user_interests FOR DELETE TO authenticated USING (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.touch_user_interests()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;
CREATE TRIGGER user_interests_touch BEFORE INSERT OR UPDATE ON public.user_interests
FOR EACH ROW EXECUTE FUNCTION public.touch_user_interests();

CREATE TABLE public.feed_interest_matches (
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  post_id uuid NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  score integer NOT NULL CHECK (score BETWEEN 0 AND 100),
  reason text NOT NULL DEFAULT '',
  interests_version timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, post_id)
);
CREATE INDEX feed_interest_matches_post_id_idx ON public.feed_interest_matches (post_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.feed_interest_matches TO authenticated;
GRANT ALL ON public.feed_interest_matches TO service_role;
ALTER TABLE public.feed_interest_matches ENABLE ROW LEVEL SECURITY;
CREATE POLICY "users read own matches" ON public.feed_interest_matches FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "users insert own matches" ON public.feed_interest_matches FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "users update own matches" ON public.feed_interest_matches FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "users delete own matches" ON public.feed_interest_matches FOR DELETE TO authenticated USING (auth.uid() = user_id);