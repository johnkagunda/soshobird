-- ─────────────────────────────────────────────
-- SoShoot multiplayer tables
-- Run this in your Supabase SQL editor
-- ─────────────────────────────────────────────

-- Active game rooms
create table if not exists public.soshoot_rooms (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  host_id     uuid not null references public.profiles(id) on delete cascade,
  status      text not null default 'waiting'  -- 'waiting' | 'playing' | 'finished'
              check (status in ('waiting','playing','finished')),
  max_players int  not null default 8,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- Players currently in a room
create table if not exists public.soshoot_players (
  id         uuid primary key default gen_random_uuid(),
  room_id    uuid not null references public.soshoot_rooms(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  score      int  not null default 0,
  kills      int  not null default 0,
  status     text not null default 'alive'   -- 'alive' | 'dead'
             check (status in ('alive','dead')),
  joined_at  timestamptz not null default now(),
  unique (room_id, user_id)
);

-- Per-game score history (best score per user)
create table if not exists public.soshoot_scores (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles(id) on delete cascade,
  room_id    uuid references public.soshoot_rooms(id) on delete set null,
  score      int  not null default 0,
  kills      int  not null default 0,
  wave       int  not null default 0,
  created_at timestamptz not null default now()
);

-- ── RLS ─────────────────────────────────────────────────────
alter table public.soshoot_rooms   enable row level security;
alter table public.soshoot_players enable row level security;
alter table public.soshoot_scores  enable row level security;

-- rooms: anyone can read; authenticated users can insert; host can update/delete
create policy "rooms_read"   on public.soshoot_rooms for select using (true);
create policy "rooms_insert" on public.soshoot_rooms for insert with check (auth.uid() = host_id);
create policy "rooms_update" on public.soshoot_rooms for update using (auth.uid() = host_id);
create policy "rooms_delete" on public.soshoot_rooms for delete using (auth.uid() = host_id);

-- players: anyone can read; auth user can manage own row
create policy "players_read"   on public.soshoot_players for select using (true);
create policy "players_insert" on public.soshoot_players for insert with check (auth.uid() = user_id);
create policy "players_update" on public.soshoot_players for update using (auth.uid() = user_id);
create policy "players_delete" on public.soshoot_players for delete using (auth.uid() = user_id);

-- scores: anyone can read; auth user can insert own
create policy "scores_read"   on public.soshoot_scores for select using (true);
create policy "scores_insert" on public.soshoot_scores for insert with check (auth.uid() = user_id);

-- ── Realtime ────────────────────────────────────────────────
-- Enable realtime on these tables so presence + broadcast works
alter publication supabase_realtime add table public.soshoot_rooms;
alter publication supabase_realtime add table public.soshoot_players;

-- ── Helper: auto-update updated_at ─────────────────────────
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger soshoot_rooms_updated_at
  before update on public.soshoot_rooms
  for each row execute function public.set_updated_at();
