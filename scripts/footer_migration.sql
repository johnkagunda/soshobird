-- ──────────────────────────────────────────────────────────────
-- KagundaFlash — Footer Items
-- Run in Supabase SQL Editor
-- ──────────────────────────────────────────────────────────────

create table if not exists public.footer_items (
  id           uuid        primary key default gen_random_uuid(),
  category     text        not null
               check (category in ('about','policy','contacts','socials','brands')),
  title        text        not null,
  link         text,          -- optional URL
  caption      text,          -- optional short description
  sort_order   integer     not null default 0,
  is_active    boolean     not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- RLS: anyone can read; only authenticated admin can write
alter table public.footer_items enable row level security;

create policy "footer_read"   on public.footer_items for select using (true);
create policy "footer_insert" on public.footer_items for insert with check (auth.role() = 'authenticated');
create policy "footer_update" on public.footer_items for update using (auth.role() = 'authenticated');
create policy "footer_delete" on public.footer_items for delete using (auth.role() = 'authenticated');

-- Auto-update updated_at
create or replace function public.set_footer_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end;
$$;

drop trigger if exists footer_items_updated_at on public.footer_items;
create trigger footer_items_updated_at
  before update on public.footer_items
  for each row execute function public.set_footer_updated_at();

-- Seed some starter rows so the footer isn't empty
insert into public.footer_items (category, title, link, caption, sort_order) values
  ('about',    'About Us',          null,                       'Learn about KagundaFlash', 0),
  ('about',    'Our Authors',       null,                       null,                       1),
  ('about',    'Contact Us',        null,                       null,                       2),
  ('about',    'Advertise With Us', null,                       null,                       3),
  ('policy',   'Privacy Policy',    null,                       null,                       0),
  ('policy',   'Terms & Conditions',null,                       null,                       1),
  ('policy',   'Cookie Policy',     null,                       null,                       2),
  ('socials',  'Twitter / X',       'https://twitter.com',      null,                       0),
  ('socials',  'Facebook',          'https://facebook.com',     null,                       1),
  ('socials',  'Instagram',         'https://instagram.com',    null,                       2),
  ('socials',  'WhatsApp',          null,                       null,                       3),
  ('contacts', 'editorial@kagundaflash.co.ke', 'mailto:editorial@kagundaflash.co.ke', 'Editorial', 0),
  ('contacts', 'ads@kagundaflash.co.ke',       'mailto:ads@kagundaflash.co.ke',       'Advertising', 1)
on conflict do nothing;
