-- ──────────────────────────────────────────────────────────────
-- KagundaFlash — Post Views tracking
-- Run in Supabase SQL Editor
-- ──────────────────────────────────────────────────────────────

-- 1. Add views_count to posts
alter table public.posts
  add column if not exists views_count integer not null default 0;

-- Index for trending sort
create index if not exists posts_views_count_idx on public.posts (views_count desc);

-- 2. Post views table — one row per view event
--    session_id: anonymous fingerprint (UUID generated client-side, stored in localStorage)
--    source: 'open' (tapped the full post) or 'readmore' (tapped Read more in feed)
create table if not exists public.post_views (
  id          uuid        primary key default gen_random_uuid(),
  post_id     uuid        not null references public.posts(id) on delete cascade,
  session_id  text        not null,          -- anonymous visitor id
  source      text        not null default 'open'
              check (source in ('open', 'readmore')),
  created_at  timestamptz not null default now()
);

-- Deduplicate: each session records one view per post per source (ever)
-- This prevents refresh-spam from inflating counts
create unique index if not exists post_views_dedup_idx
  on public.post_views (post_id, session_id, source);

-- RLS — anyone can insert, no one can read individual rows (privacy)
alter table public.post_views enable row level security;

create policy "views_insert" on public.post_views
  for insert with check (true);

-- 3. Trigger: increment views_count on posts when a view is inserted
create or replace function public.handle_view_insert()
returns trigger language plpgsql security definer as $$
begin
  update public.posts
  set views_count = views_count + 1
  where id = new.post_id;
  return new;
end;
$$;

drop trigger if exists on_view_insert on public.post_views;
create trigger on_view_insert
  after insert on public.post_views
  for each row execute function public.handle_view_insert();

-- 4. Enable realtime on post_views so view counts update live (optional)
-- alter publication supabase_realtime add table public.post_views;
