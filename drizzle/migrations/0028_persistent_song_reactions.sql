CREATE TABLE public.track_reactions (
 track_id uuid NOT NULL REFERENCES public.tracks(id) ON DELETE CASCADE,
 user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 kind text NOT NULL CHECK (kind IN ('like', 'dislike')),
 PRIMARY KEY (track_id, user_id)
);
CREATE INDEX track_reactions_user_idx ON public.track_reactions(user_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.track_reactions TO authenticated;
GRANT SELECT ON public.track_reactions TO anon;
GRANT ALL ON public.track_reactions TO service_role;
ALTER TABLE public.track_reactions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "reactions follow visible songs" ON public.track_reactions FOR SELECT TO anon, authenticated USING (EXISTS (SELECT 1 FROM public.tracks t WHERE t.id = track_id));
CREATE POLICY "members react to visible songs" ON public.track_reactions FOR INSERT TO authenticated WITH CHECK (user_id = (SELECT auth.uid()) AND EXISTS (SELECT 1 FROM public.tracks t WHERE t.id = track_id));
CREATE POLICY "members change own song reactions" ON public.track_reactions FOR UPDATE TO authenticated USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()) AND EXISTS (SELECT 1 FROM public.tracks t WHERE t.id = track_id));
CREATE POLICY "members remove own song reactions" ON public.track_reactions FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()));