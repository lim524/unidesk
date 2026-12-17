-- ============================================================================
-- UNIDESK Standalone Supabase Cloud Sync + KakaoTalk Auto-Sender Queue Schema
-- Compatible with fresh Supabase projects (zero external table dependencies).
-- Run once in Supabase SQL Editor.
-- ============================================================================
BEGIN;

-- 1. Per-User Cloud Workspace State + Desktop Bridge Pairing
CREATE TABLE IF NOT EXISTS public.unidesk_workspaces (
  owner_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  academy_name text NOT NULL DEFAULT '유니데스크 수학연구소',
  state jsonb NOT NULL DEFAULT '{}'::jsonb,
  device_token text UNIQUE NOT NULL DEFAULT ('udsk_live_' || replace(gen_random_uuid()::text, '-', '')),
  bridge_last_seen_at timestamptz,
  bridge_hostname text,
  bridge_version text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_unidesk_workspaces_device_token
  ON public.unidesk_workspaces (device_token);

ALTER TABLE public.unidesk_workspaces ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "unidesk_workspaces_owner_all" ON public.unidesk_workspaces;
CREATE POLICY "unidesk_workspaces_owner_all"
  ON public.unidesk_workspaces
  FOR ALL
  TO authenticated
  USING (owner_id = auth.uid())
  WITH CHECK (owner_id = auth.uid());

-- 2. Cloud KakaoTalk Auto-Send Queue (Pull-based for Windows Desktop Bridge App)
CREATE TABLE IF NOT EXISTS public.unidesk_kakao_jobs (
  id text PRIMARY KEY,
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  batch_id text NOT NULL,
  student_id text,
  student_name text NOT NULL,
  recipient_name text NOT NULL,
  template_name text NOT NULL DEFAULT '',
  message_text text NOT NULL,
  attachment_data_url text,
  status text NOT NULL DEFAULT 'approved'
    CHECK (status IN ('draft', 'approved', 'sending', 'sent', 'failed', 'canceled')),
  error_message text,
  claimed_at timestamptz,
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_unidesk_kakao_jobs_owner_status
  ON public.unidesk_kakao_jobs (owner_id, status, created_at);

CREATE INDEX IF NOT EXISTS idx_unidesk_kakao_jobs_owner_created
  ON public.unidesk_kakao_jobs (owner_id, created_at DESC);

ALTER TABLE public.unidesk_kakao_jobs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "unidesk_kakao_jobs_owner_all" ON public.unidesk_kakao_jobs;
CREATE POLICY "unidesk_kakao_jobs_owner_all"
  ON public.unidesk_kakao_jobs
  FOR ALL
  TO authenticated
  USING (owner_id = auth.uid())
  WITH CHECK (owner_id = auth.uid());

-- 3. Authenticated RPC: Rotate Personal Device Pairing Token
CREATE OR REPLACE FUNCTION public.unidesk_regenerate_device_token()
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_token text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  v_token := 'udsk_live_' || replace(gen_random_uuid()::text, '-', '');

  INSERT INTO public.unidesk_workspaces (owner_id, device_token, updated_at)
  VALUES (v_uid, v_token, now())
  ON CONFLICT (owner_id)
  DO UPDATE SET
    device_token = EXCLUDED.device_token,
    bridge_last_seen_at = NULL,
    bridge_hostname = NULL,
    updated_at = now();

  RETURN v_token;
END;
$$;

REVOKE ALL ON FUNCTION public.unidesk_regenerate_device_token() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.unidesk_regenerate_device_token() TO authenticated;

-- 4. Device-Token RPC: Desktop Bridge Heartbeat
CREATE OR REPLACE FUNCTION public.unidesk_bridge_heartbeat(
  p_device_token text,
  p_hostname text DEFAULT NULL,
  p_version text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ws public.unidesk_workspaces%ROWTYPE;
  v_pending integer;
  v_sent_today integer;
BEGIN
  IF p_device_token IS NULL OR length(trim(p_device_token)) < 16 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'INVALID_TOKEN');
  END IF;

  UPDATE public.unidesk_workspaces
     SET bridge_last_seen_at = now(),
         bridge_hostname = coalesce(nullif(trim(p_hostname), ''), bridge_hostname),
         bridge_version = coalesce(nullif(trim(p_version), ''), bridge_version)
   WHERE device_token = trim(p_device_token)
   RETURNING * INTO v_ws;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'TOKEN_NOT_FOUND');
  END IF;

  SELECT count(*)::integer INTO v_pending
    FROM public.unidesk_kakao_jobs
   WHERE owner_id = v_ws.owner_id
     AND status IN ('approved', 'sending');

  SELECT count(*)::integer INTO v_sent_today
    FROM public.unidesk_kakao_jobs
   WHERE owner_id = v_ws.owner_id
     AND status = 'sent'
     AND sent_at >= date_trunc('day', now());

  RETURN jsonb_build_object(
    'ok', true,
    'academy_name', v_ws.academy_name,
    'pending_count', v_pending,
    'sent_today_count', v_sent_today,
    'server_time', now()
  );
END;
$$;

REVOKE ALL ON FUNCTION public.unidesk_bridge_heartbeat(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.unidesk_bridge_heartbeat(text, text, text) TO anon, authenticated;

-- 5. Device-Token RPC: Atomically Claim Approved Kakao Jobs for Sending
CREATE OR REPLACE FUNCTION public.unidesk_bridge_claim_jobs(
  p_device_token text,
  p_limit integer DEFAULT 5
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner_id uuid;
  v_limit integer := LEAST(GREATEST(coalesce(p_limit, 5), 1), 20);
  v_jobs jsonb;
BEGIN
  IF p_device_token IS NULL OR length(trim(p_device_token)) < 16 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'INVALID_TOKEN', 'jobs', '[]'::jsonb);
  END IF;

  SELECT owner_id INTO v_owner_id
    FROM public.unidesk_workspaces
   WHERE device_token = trim(p_device_token);

  IF v_owner_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'TOKEN_NOT_FOUND', 'jobs', '[]'::jsonb);
  END IF;

  -- Recover stuck 'sending' jobs older than 5 minutes back to 'approved'
  UPDATE public.unidesk_kakao_jobs
     SET status = 'approved',
         claimed_at = NULL,
         updated_at = now()
   WHERE owner_id = v_owner_id
     AND status = 'sending'
     AND claimed_at < now() - interval '5 minutes';

  WITH picked AS (
    SELECT id
      FROM public.unidesk_kakao_jobs
     WHERE owner_id = v_owner_id
       AND status = 'approved'
     ORDER BY created_at ASC
     LIMIT v_limit
     FOR UPDATE SKIP LOCKED
  ),
  updated AS (
    UPDATE public.unidesk_kakao_jobs j
       SET status = 'sending',
           claimed_at = now(),
           updated_at = now()
      FROM picked
     WHERE j.id = picked.id
     RETURNING j.id, j.batch_id, j.student_name, j.recipient_name, j.template_name,
               j.message_text, j.attachment_data_url, j.created_at
  )
  SELECT coalesce(jsonb_agg(to_jsonb(updated) ORDER BY updated.created_at ASC), '[]'::jsonb)
    INTO v_jobs
    FROM updated;

  RETURN jsonb_build_object('ok', true, 'jobs', v_jobs);
END;
$$;

REVOKE ALL ON FUNCTION public.unidesk_bridge_claim_jobs(text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.unidesk_bridge_claim_jobs(text, integer) TO anon, authenticated;

-- 6. Device-Token RPC: Mark Claimed Kakao Job as Sent or Failed
CREATE OR REPLACE FUNCTION public.unidesk_bridge_complete_job(
  p_device_token text,
  p_job_id text,
  p_success boolean,
  p_error text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner_id uuid;
BEGIN
  IF p_device_token IS NULL OR length(trim(p_device_token)) < 16 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'INVALID_TOKEN');
  END IF;

  SELECT owner_id INTO v_owner_id
    FROM public.unidesk_workspaces
   WHERE device_token = trim(p_device_token);

  IF v_owner_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'TOKEN_NOT_FOUND');
  END IF;

  UPDATE public.unidesk_kakao_jobs
     SET status = CASE WHEN p_success THEN 'sent' ELSE 'failed' END,
         sent_at = CASE WHEN p_success THEN now() ELSE sent_at END,
         error_message = CASE WHEN p_success THEN NULL ELSE left(coalesce(p_error, '발송 실패'), 500) END,
         updated_at = now()
   WHERE id = p_job_id
     AND owner_id = v_owner_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'JOB_NOT_FOUND');
  END IF;

  RETURN jsonb_build_object('ok', true, 'job_id', p_job_id, 'status', CASE WHEN p_success THEN 'sent' ELSE 'failed' END);
END;
$$;

REVOKE ALL ON FUNCTION public.unidesk_bridge_complete_job(text, text, boolean, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.unidesk_bridge_complete_job(text, text, boolean, text) TO anon, authenticated;

-- 7. Enable Supabase Realtime on both tables (safe if already added)
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.unidesk_workspaces;
EXCEPTION
  WHEN duplicate_object THEN NULL;
  WHEN undefined_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.unidesk_kakao_jobs;
EXCEPTION
  WHEN duplicate_object THEN NULL;
  WHEN undefined_object THEN NULL;
END $$;

NOTIFY pgrst, 'reload schema';
COMMIT;
