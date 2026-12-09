-- Leaderboard display data only, including the optional unit users choose to share.
-- Do not store email or private learning history here.
create table if not exists public.member_scores (
  user_id uuid primary key references auth.users (id) on delete cascade,
  nickname text not null check (char_length(nickname) between 1 and 24),
  avatar text not null default '🙂' check (char_length(avatar) <= 12),
  xp integer not null default 0 check (xp >= 0),
  weekly_xp integer not null default 0 check (weekly_xp >= 0),
  week_key text not null default '',
  lao_xp integer not null default 0 check (lao_xp >= 0),
  lao_weekly_xp integer not null default 0 check (lao_weekly_xp >= 0),
  lao_week_key text not null default '',
  streak integer not null default 0 check (streak >= 0),
  updated_at timestamptz not null default now()
);

alter table public.member_scores enable row level security;

alter table public.member_scores
  add column if not exists unit text not null default ''
  check (char_length(unit) <= 60);

revoke all on public.member_scores from anon;
grant select on public.member_scores to authenticated;
grant insert (unit), update (unit) on public.member_scores to authenticated;
grant insert (user_id, nickname, avatar, xp, weekly_xp, week_key, lao_xp, lao_weekly_xp, lao_week_key, streak, updated_at)
  on public.member_scores to authenticated;
grant update (nickname, avatar, xp, weekly_xp, week_key, lao_xp, lao_weekly_xp, lao_week_key, streak, updated_at)
  on public.member_scores to authenticated;

drop policy if exists "Authenticated users can read leaderboard" on public.member_scores;
create policy "Authenticated users can read leaderboard"
  on public.member_scores for select to authenticated using (true);

drop policy if exists "Users can create their own score" on public.member_scores;
create policy "Users can create their own score"
  on public.member_scores for insert to authenticated with check (auth.uid() = user_id);

drop policy if exists "Users can update their own score" on public.member_scores;
create policy "Users can update their own score"
  on public.member_scores for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Users can delete their own score" on public.member_scores;
create policy "Users can delete their own score"
  on public.member_scores for delete to authenticated using (auth.uid() = user_id);

create index if not exists member_scores_xp_idx on public.member_scores (xp desc);
create index if not exists member_scores_weekly_idx on public.member_scores (week_key, weekly_xp desc);
create index if not exists member_scores_lao_xp_idx on public.member_scores (lao_xp desc);
create index if not exists member_scores_lao_weekly_idx on public.member_scores (lao_week_key, lao_weekly_xp desc);

-- Per-account learning state stays private to its owner. Personal profile fields
-- and uploaded avatar photos are intentionally not copied into this table.
create table if not exists public.member_progress (
  user_id uuid primary key references auth.users (id) on delete cascade,
  learning_state jsonb not null default '{}'::jsonb check (jsonb_typeof(learning_state) = 'object'),
  updated_at timestamptz not null default now()
);

alter table public.member_progress enable row level security;
revoke all on public.member_progress from anon;
grant select, insert, update on public.member_progress to authenticated;

drop policy if exists "Users can read their own learning state" on public.member_progress;
create policy "Users can read their own learning state"
  on public.member_progress for select to authenticated using (auth.uid() = user_id);

drop policy if exists "Users can create their own learning state" on public.member_progress;
create policy "Users can create their own learning state"
  on public.member_progress for insert to authenticated with check (auth.uid() = user_id);

drop policy if exists "Users can update their own learning state" on public.member_progress;
create policy "Users can update their own learning state"
  on public.member_progress for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
