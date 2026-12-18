BEGIN;

ALTER TABLE public.medpath_ai_provider_usage_daily
DROP CONSTRAINT IF EXISTS medpath_ai_provider_usage_daily_provider_check;

ALTER TABLE public.medpath_ai_provider_usage_daily
ADD CONSTRAINT medpath_ai_provider_usage_daily_provider_check
CHECK (provider IN ('cloudflare', 'groq', 'gemini', 'tavily'));

CREATE OR REPLACE FUNCTION public.consume_medpath_ai_provider_quota(
  p_provider text,
  p_daily_limit integer DEFAULT 25
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_user uuid := auth.uid();
  v_day date := (now() AT TIME ZONE 'utc')::date;
  v_row public.medpath_ai_provider_usage_daily%rowtype;
  v_max integer;
  v_cap integer;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED';
  END IF;

  IF p_provider IS NULL OR p_provider NOT IN ('cloudflare','groq','gemini','tavily') THEN
    RAISE EXCEPTION 'INVALID_PROVIDER';
  END IF;

  v_max := CASE p_provider
    WHEN 'cloudflare' THEN 25
    WHEN 'groq' THEN 80
    WHEN 'gemini' THEN 20
    WHEN 'tavily' THEN 50
    ELSE 1
  END;

  v_cap := LEAST(v_max, GREATEST(1, COALESCE(p_daily_limit, v_max)));

  INSERT INTO public.medpath_ai_provider_usage_daily(provider, usage_date)
  VALUES (p_provider, v_day)
  ON CONFLICT (provider, usage_date) DO NOTHING;

  SELECT * INTO v_row
  FROM public.medpath_ai_provider_usage_daily
  WHERE provider = p_provider AND usage_date = v_day
  FOR UPDATE;

  IF v_row.request_count >= v_cap THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'provider', p_provider,
      'used', v_row.request_count,
      'dailyLimit', v_cap,
      'resetAt', ((v_day + 1)::timestamp AT TIME ZONE 'utc')
    );
  END IF;

  UPDATE public.medpath_ai_provider_usage_daily
  SET request_count = request_count + 1, updated_at = now()
  WHERE provider = p_provider AND usage_date = v_day
  RETURNING * INTO v_row;

  RETURN jsonb_build_object(
    'allowed', true,
    'provider', p_provider,
    'used', v_row.request_count,
    'dailyLimit', v_cap,
    'remaining', GREATEST(0, v_cap - v_row.request_count),
    'resetAt', ((v_day + 1)::timestamp AT TIME ZONE 'utc')
  );
END;
$function$;

COMMIT;
