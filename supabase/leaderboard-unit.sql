-- The unit is an optional label shared with signed-in leaderboard viewers.
alter table public.member_scores
  add column if not exists unit text not null default ''
  check (char_length(unit) <= 60);

grant insert (unit), update (unit) on public.member_scores to authenticated;
notify pgrst, 'reload schema';
