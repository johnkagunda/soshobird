-- ──────────────────────────────────────────────────────────────
-- KagundaFlash Blog — adds title and topic columns to posts
-- Run in Supabase SQL Editor
-- ──────────────────────────────────────────────────────────────

-- Add title column (bold headline for each blog post)
alter table public.posts
  add column if not exists title text;

-- Add topic column (category / tag e.g. "News", "Sports", "Tech")
alter table public.posts
  add column if not exists topic text;

-- Index for filtering by topic
create index if not exists posts_topic_idx on public.posts (topic);
