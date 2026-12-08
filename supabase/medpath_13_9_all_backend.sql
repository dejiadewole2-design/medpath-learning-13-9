-- MedPath Learning 13.9 complete Supabase setup.
-- Run this entire file once in Supabase SQL Editor.
-- It creates owner-scoped cloud data, app-state sync and gradebook storage.

-- 1. Legacy bucket sync table used by earlier clients.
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

-- 2. Full MedPath application snapshot (one atomic revision per student account).
create table if not exists public.user_app_state (
  user_id uuid primary key references auth.users(id) on delete cascade,
  payload jsonb not null default '{"schemaVersion":1,"records":{}}'::jsonb,
  revision bigint not null default 1 check (revision > 0),
  updated_at timestamptz not null default now(),
  check (jsonb_typeof(payload) = 'object'),
  check (jsonb_typeof(payload->'records') = 'object')
);
alter table public.user_app_state enable row level security;
drop policy if exists "Students read their own app state" on public.user_app_state;
create policy "Students read their own app state" on public.user_app_state for select to authenticated using (auth.uid() = user_id);
revoke insert, update, delete on public.user_app_state from anon, authenticated;
grant select on public.user_app_state to authenticated;
create or replace function public.save_user_app_state(p_payload jsonb, p_expected_revision bigint)
returns table(revision bigint, updated_at timestamptz)
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_user_id uuid := auth.uid(); v_revision bigint; v_updated_at timestamptz;
begin
  if v_user_id is null then raise exception 'APP_STATE_AUTH_REQUIRED'; end if;
  if jsonb_typeof(p_payload) <> 'object' or jsonb_typeof(p_payload->'records') <> 'object' or p_expected_revision < 0 then raise exception 'APP_STATE_INVALID_PAYLOAD'; end if;
  if p_expected_revision = 0 then
    insert into public.user_app_state(user_id,payload,revision,updated_at) values(v_user_id,p_payload,1,now())
    on conflict(user_id) do nothing returning user_app_state.revision,user_app_state.updated_at into v_revision,v_updated_at;
  else
    update public.user_app_state s set payload=p_payload,revision=s.revision+1,updated_at=now()
    where s.user_id=v_user_id and s.revision=p_expected_revision returning s.revision,s.updated_at into v_revision,v_updated_at;
  end if;
  if v_revision is null then raise exception 'APP_STATE_REVISION_CONFLICT'; end if;
  return query select v_revision,v_updated_at;
end; $$;
revoke all on function public.save_user_app_state(jsonb,bigint) from public, anon;
grant execute on function public.save_user_app_state(jsonb,bigint) to authenticated;

-- 3. Academic gradebook cloud snapshots, separated by programme and academic level.
create table if not exists public.user_academic_gradebooks (
  user_id uuid not null references auth.users(id) on delete cascade,
  programme_key text not null check (programme_key ~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$'),
  programme_name text not null check (char_length(programme_name) between 1 and 120),
  academic_level text not null check (char_length(academic_level) between 1 and 40),
  payload jsonb not null default '{"bands":[],"records":[]}'::jsonb,
  revision bigint not null default 1 check (revision > 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, programme_key, academic_level),
  check (jsonb_typeof(payload) = 'object'),
  check (jsonb_typeof(payload->'bands') = 'array'),
  check (jsonb_typeof(payload->'records') = 'array')
);
create index if not exists user_academic_gradebooks_updated_idx on public.user_academic_gradebooks(user_id,updated_at desc);
alter table public.user_academic_gradebooks enable row level security;
drop policy if exists "Students read their own academic gradebooks" on public.user_academic_gradebooks;
create policy "Students read their own academic gradebooks" on public.user_academic_gradebooks for select to authenticated using (auth.uid() = user_id);
revoke insert, update, delete on public.user_academic_gradebooks from anon, authenticated;
grant select on public.user_academic_gradebooks to authenticated;
create or replace function public.save_user_academic_gradebook(p_programme_key text,p_programme_name text,p_academic_level text,p_payload jsonb,p_expected_revision bigint)
returns table(revision bigint,updated_at timestamptz)
language plpgsql security definer set search_path=public,pg_temp as $$
declare v_user_id uuid:=auth.uid(); v_revision bigint; v_updated_at timestamptz;
begin
 if v_user_id is null then raise exception 'GRADEBOOK_AUTH_REQUIRED'; end if;
 if p_programme_key !~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$' or char_length(p_programme_name) not between 1 and 120 or char_length(p_academic_level) not between 1 and 40 or jsonb_typeof(p_payload)<>'object' or jsonb_typeof(p_payload->'bands')<>'array' or jsonb_typeof(p_payload->'records')<>'array' or p_expected_revision<0 then raise exception 'GRADEBOOK_INVALID_PAYLOAD'; end if;
 if p_expected_revision=0 then
  insert into public.user_academic_gradebooks(user_id,programme_key,programme_name,academic_level,payload,revision,updated_at) values(v_user_id,p_programme_key,p_programme_name,p_academic_level,p_payload,1,now()) on conflict(user_id,programme_key,academic_level) do nothing returning user_academic_gradebooks.revision,user_academic_gradebooks.updated_at into v_revision,v_updated_at;
 else
  update public.user_academic_gradebooks g set programme_name=p_programme_name,payload=p_payload,revision=g.revision+1,updated_at=now() where g.user_id=v_user_id and g.programme_key=p_programme_key and g.academic_level=p_academic_level and g.revision=p_expected_revision returning g.revision,g.updated_at into v_revision,v_updated_at;
 end if;
 if v_revision is null then raise exception 'GRADEBOOK_REVISION_CONFLICT'; end if;
 return query select v_revision,v_updated_at;
end; $$;
revoke all on function public.save_user_academic_gradebook(text,text,text,jsonb,bigint) from public,anon;
grant execute on function public.save_user_academic_gradebook(text,text,text,jsonb,bigint) to authenticated;
