-- UNIDESK P0 Security Migration: Distributed Per-User API Rate Limiting
-- Works both alongside existing cosmath_* tables and on standalone Supabase projects.
BEGIN;

CREATE TABLE IF NOT EXISTS public.unidesk_api_rate_limits (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  action text NOT NULL,
  window_start timestamptz NOT NULL,
  request_count integer NOT NULL DEFAULT 1 CHECK (request_count >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, action, window_start)
);

CREATE INDEX IF NOT EXISTS idx_unidesk_api_rate_limits_window
  ON public.unidesk_api_rate_limits (window_start);

ALTER TABLE public.unidesk_api_rate_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.unidesk_api_rate_limits FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.unidesk_check_rate_limit(
  p_action text,
  p_limit integer DEFAULT 20,
  p_window_seconds integer DEFAULT 60
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_window_sec integer := GREATEST(coalesce(p_window_seconds, 60), 10);
  v_limit integer := GREATEST(coalesce(p_limit, 20), 1);
  v_now timestamptz := now();
  v_bucket_epoch bigint;
  v_window_start timestamptz;
  v_count integer;
  v_retry_after integer;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('allowed', false, 'retry_after', v_window_sec);
  END IF;

  v_bucket_epoch := (floor(extract(epoch FROM v_now) / v_window_sec)::bigint) * v_window_sec;
  v_window_start := to_timestamp(v_bucket_epoch);

  -- Periodic cleanup of stale windows (> 1 hour old)
  DELETE FROM public.unidesk_api_rate_limits
   WHERE window_start < v_now - interval '1 hour';

  INSERT INTO public.unidesk_api_rate_limits (user_id, action, window_start, request_count, updated_at)
  VALUES (v_uid, coalesce(nullif(trim(p_action), ''), 'api'), v_window_start, 1, v_now)
  ON CONFLICT (user_id, action, window_start)
  DO UPDATE SET
    request_count = public.unidesk_api_rate_limits.request_count + 1,
    updated_at = v_now
  RETURNING request_count INTO v_count;

  v_retry_after := GREATEST(1, ceil(extract(epoch FROM (v_window_start + make_interval(secs => v_window_sec) - v_now)))::integer);

  IF v_count > v_limit THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'limit', v_limit,
      'remaining', 0,
      'retry_after', v_retry_after
    );
  END IF;

  RETURN jsonb_build_object(
    'allowed', true,
    'limit', v_limit,
    'remaining', GREATEST(0, v_limit - v_count),
    'retry_after', 0
  );
END;
$$;

REVOKE ALL ON FUNCTION public.unidesk_check_rate_limit(text, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.unidesk_check_rate_limit(text, integer, integer) TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
