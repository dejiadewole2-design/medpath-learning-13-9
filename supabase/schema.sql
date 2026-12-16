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

-- MedPath 14.3.2: shared daily provider caps for the app-wide free AI accounts.
-- This stores only provider names, dates and request counts; never prompts or outputs.
create table if not exists public.medpath_ai_provider_usage_daily (
  provider text not null check (provider in ('cloudflare','groq','gemini')),
  usage_date date not null,
  request_count integer not null default 0 check (request_count >= 0),
  updated_at timestamptz not null default now(),
  primary key (provider, usage_date)
);
alter table public.medpath_ai_provider_usage_daily enable row level security;
revoke all on table public.medpath_ai_provider_usage_daily from anon, authenticated;
create or replace function public.consume_medpath_ai_provider_quota(
  p_provider text,
  p_daily_limit integer default 25
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_day date := (now() at time zone 'utc')::date;
  v_row public.medpath_ai_provider_usage_daily%rowtype;
  v_max integer;
  v_cap integer;
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  if p_provider is null or p_provider not in ('cloudflare','groq','gemini') then raise exception 'INVALID_PROVIDER'; end if;
  v_max := case p_provider when 'cloudflare' then 25 when 'groq' then 80 when 'gemini' then 20 else 1 end;
  v_cap := least(v_max, greatest(1, coalesce(p_daily_limit, v_max)));
  insert into public.medpath_ai_provider_usage_daily(provider, usage_date) values (p_provider, v_day)
  on conflict (provider, usage_date) do nothing;
  select * into v_row from public.medpath_ai_provider_usage_daily
  where provider = p_provider and usage_date = v_day for update;
  if v_row.request_count >= v_cap then
    return jsonb_build_object('allowed', false, 'provider', p_provider, 'used', v_row.request_count, 'dailyLimit', v_cap, 'resetAt', ((v_day + 1)::timestamp at time zone 'utc'));
  end if;
  update public.medpath_ai_provider_usage_daily set request_count = request_count + 1, updated_at = now()
  where provider = p_provider and usage_date = v_day returning * into v_row;
  return jsonb_build_object('allowed', true, 'provider', p_provider, 'used', v_row.request_count, 'dailyLimit', v_cap, 'remaining', greatest(0, v_cap - v_row.request_count), 'resetAt', ((v_day + 1)::timestamp at time zone 'utc'));
end;
$$;
revoke all on function public.consume_medpath_ai_provider_quota(text, integer) from public;
grant execute on function public.consume_medpath_ai_provider_quota(text, integer) to authenticated;
