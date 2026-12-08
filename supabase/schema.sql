-- CBT Practice Hub Phase 10: per-user cloud sync storage
create table if not exists public.user_sync_data (
  user_id uuid not null references auth.users(id) on delete cascade,
  bucket text not null check (bucket in ('study-data','profile','preferences')),
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, bucket)
);
alter table public.user_sync_data enable row level security;
drop policy if exists "Users can read their own sync data" on public.user_sync_data;
create policy "Users can read their own sync data" on public.user_sync_data for select to authenticated using (auth.uid() = user_id);
drop policy if exists "Users can insert their own sync data" on public.user_sync_data;
create policy "Users can insert their own sync data" on public.user_sync_data for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists "Users can update their own sync data" on public.user_sync_data;
create policy "Users can update their own sync data" on public.user_sync_data for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
grant select, insert, update on public.user_sync_data to authenticated;
