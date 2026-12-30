-- HabitFlow core schema (local-first client with per-user cloud sync).
-- This migration is intentionally self-contained for new Supabase projects.

create table if not exists public.habits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  local_id text not null,
  name text not null,
  icon text,
  frequency jsonb,
  reminder jsonb,
  active boolean default true,
  created_at timestamptz,
  updated_at timestamptz,
  deleted_at timestamptz,
  constraint habits_user_local_unique unique (user_id, local_id)
);

create table if not exists public.completions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  habit_id uuid not null references public.habits(id) on delete cascade,
  date text not null,
  created_at timestamptz,
  updated_at timestamptz,
  constraint completions_user_habit_date_unique unique (user_id, habit_id, date)
);

create index if not exists completions_habit_id_idx
  on public.completions (habit_id);

alter table public.habits enable row level security;
alter table public.completions enable row level security;

drop policy if exists "Users can view own habits" on public.habits;
drop policy if exists "Users can insert own habits" on public.habits;
drop policy if exists "Users can update own habits" on public.habits;
drop policy if exists "Users can delete own habits" on public.habits;
drop policy if exists "Users can view own completions" on public.completions;
drop policy if exists "Users can insert own completions" on public.completions;
drop policy if exists "Users can update own completions" on public.completions;
drop policy if exists "Users can delete own completions" on public.completions;

create policy "Users can view own habits" on public.habits
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Users can insert own habits" on public.habits
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Users can update own habits" on public.habits
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "Users can delete own habits" on public.habits
  for delete to authenticated using ((select auth.uid()) = user_id);

create policy "Users can view own completions" on public.completions
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Users can insert own completions" on public.completions
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Users can update own completions" on public.completions
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "Users can delete own completions" on public.completions
  for delete to authenticated using ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.habits to authenticated;
grant select, insert, update, delete on public.completions to authenticated;
