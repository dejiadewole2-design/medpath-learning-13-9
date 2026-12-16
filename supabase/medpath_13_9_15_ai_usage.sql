-- MedPath Learning 13.9.15: per-account AI usage protection for free-tier provider quotas.
-- Run in Supabase SQL Editor. This stores counts only; no prompts, answers, audio, or files are stored.

create table if not exists public.medpath_ai_usage_daily (
  user_id uuid not null references auth.users(id) on delete cascade,
  usage_date date not null,
  request_count integer not null default 0 check (request_count >= 0),
  feature_counts jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, usage_date)
);

alter table public.medpath_ai_usage_daily enable row level security;
revoke all on table public.medpath_ai_usage_daily from anon, authenticated;
drop policy if exists "Users can read their own MedPath AI usage" on public.medpath_ai_usage_daily;
create policy "Users can read their own MedPath AI usage"
  on public.medpath_ai_usage_daily for select
  to authenticated using (auth.uid() = user_id);

create or replace function public.consume_medpath_ai_quota(
  p_feature text,
  p_daily_limit integer default 80,
  p_feature_limit integer default 40
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_day date := (now() at time zone 'utc')::date;
  v_row public.medpath_ai_usage_daily%rowtype;
  v_feature_used integer;
  v_daily_cap integer := least(80, greatest(1, coalesce(p_daily_limit, 80)));
  v_feature_cap integer;
begin
  if v_user is null then
    raise exception 'AUTH_REQUIRED';
  end if;
  if p_feature is null or p_feature !~ '^[a-z_]{2,24}$' then
    raise exception 'INVALID_FEATURE';
  end if;

  insert into public.medpath_ai_usage_daily(user_id, usage_date)
  values (v_user, v_day)
  on conflict (user_id, usage_date) do nothing;

  select * into v_row
  from public.medpath_ai_usage_daily
  where user_id = v_user and usage_date = v_day
  for update;

  v_feature_used := coalesce((v_row.feature_counts ->> p_feature)::integer, 0);
  v_feature_cap := least(
    case p_feature when 'tutor' then 40 when 'mcq' then 20 when 'theory' then 20 when 'voice' then 20 when 'audio' then 10 when 'web' then 10 else 10 end,
    greatest(1, coalesce(p_feature_limit, 10))
  );
  if v_row.request_count >= v_daily_cap
     or v_feature_used >= v_feature_cap then
    return jsonb_build_object(
      'allowed', false,
      'used', v_row.request_count,
      'dailyLimit', v_daily_cap,
      'featureUsed', v_feature_used,
      'featureLimit', v_feature_cap,
      'resetAt', ((v_day + 1)::timestamp at time zone 'utc')
    );
  end if;

  update public.medpath_ai_usage_daily
  set request_count = request_count + 1,
      feature_counts = jsonb_set(feature_counts, array[p_feature], to_jsonb(v_feature_used + 1), true),
      updated_at = now()
  where user_id = v_user and usage_date = v_day
  returning * into v_row;

  return jsonb_build_object(
    'allowed', true,
    'used', v_row.request_count,
    'dailyLimit', v_daily_cap,
    'remaining', greatest(0, v_daily_cap - v_row.request_count),
    'featureUsed', v_feature_used + 1,
    'featureLimit', v_feature_cap,
    'featureRemaining', greatest(0, v_feature_cap - (v_feature_used + 1)),
    'resetAt', ((v_day + 1)::timestamp at time zone 'utc')
  );
end;
$$;

create or replace function public.get_medpath_ai_usage()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_day date := (now() at time zone 'utc')::date;
  v_row public.medpath_ai_usage_daily%rowtype;
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  select * into v_row from public.medpath_ai_usage_daily
  where user_id = v_user and usage_date = v_day;
  return jsonb_build_object(
    'used', coalesce(v_row.request_count, 0),
    'features', coalesce(v_row.feature_counts, '{}'::jsonb),
    'date', v_day,
    'resetAt', ((v_day + 1)::timestamp at time zone 'utc')
  );
end;
$$;

revoke all on function public.consume_medpath_ai_quota(text, integer, integer) from public;
revoke all on function public.get_medpath_ai_usage() from public;
grant execute on function public.consume_medpath_ai_quota(text, integer, integer) to authenticated;
grant execute on function public.get_medpath_ai_usage() to authenticated;
grant select on public.medpath_ai_usage_daily to authenticated;
