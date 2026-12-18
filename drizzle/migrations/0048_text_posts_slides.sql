alter table public.posts
  add column if not exists text_content text,
  add column if not exists text_slides text[] not null default '{}';

alter table public.posts alter column image_url drop not null;

do $$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.posts'::regclass and conname = 'posts_text_slides_max') then
    alter table public.posts add constraint posts_text_slides_max check (cardinality(text_slides) <= 10);
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.posts'::regclass and conname = 'posts_has_content') then
    alter table public.posts add constraint posts_has_content check (
      image_url is not null or (cardinality(text_slides) between 1 and 10)
    );
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.posts'::regclass and conname = 'posts_text_content_length') then
    alter table public.posts add constraint posts_text_content_length check (text_content is null or char_length(text_content) <= 20000);
  end if;
end $$;

comment on column public.posts.text_content is 'Full text of a text post, as written by its author.';
comment on column public.posts.text_slides is 'The author''s text split into slides, at most 10. Empty for photo, video and music posts.';