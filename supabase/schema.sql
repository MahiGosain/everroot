-- Run once in the Supabase SQL Editor for this project.
create table if not exists public.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 120),
  category text not null default 'Personal',
  color text not null default '#5D9B72',
  created_at timestamptz not null default now()
);

create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  goal_id uuid not null references public.goals (id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 180),
  description text not null default '',
  date date not null,
  duration integer not null default 30 check (duration between 5 and 600),
  completed boolean not null default false,
  completed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists goals_user_created_idx on public.goals (user_id, created_at);
create index if not exists tasks_goal_date_idx on public.tasks (goal_id, date);

alter table public.goals enable row level security;
alter table public.tasks enable row level security;

grant select, insert, update, delete on public.goals to authenticated;
grant select, insert, update, delete on public.tasks to authenticated;

drop policy if exists "Users manage their own goals" on public.goals;
create policy "Users manage their own goals" on public.goals
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users manage tasks in their own goals" on public.tasks;
create policy "Users manage tasks in their own goals" on public.tasks
  for all to authenticated
  using (exists (
    select 1 from public.goals g
    where g.id = tasks.goal_id and g.user_id = (select auth.uid())
  ))
  with check (exists (
    select 1 from public.goals g
    where g.id = tasks.goal_id and g.user_id = (select auth.uid())
  ));
