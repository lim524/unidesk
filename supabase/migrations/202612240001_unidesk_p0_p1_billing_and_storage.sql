-- ============================================================================
-- UNIDESK P0 + P1 Migration:
-- 1) Bank-Transfer Payment Requests & Atomic Approval RPC (Manual + PayAction Webhook)
-- 2) Immutable AI Point Ledger + Consume/Refund RPCs
-- 3) Normalized Problem Bank & Saved Exam Papers Tables (Multi-User / Academy Ready)
-- 4) Supabase Storage Bucket ('unidesk-assets') for Problem Figures (Eliminates localStorage 5MB overflow)
--
-- Standalone-compatible: works on fresh Supabase projects AND alongside cosmath_* tables.
-- Run once in Supabase SQL Editor.
-- ============================================================================
BEGIN;

-- 1) Per-Owner / Academy Point Wallet & Subscription Plan
CREATE TABLE IF NOT EXISTS public.unidesk_point_wallets (
  owner_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  academy_id uuid,
  balance integer NOT NULL DEFAULT 50 CHECK (balance >= 0),
  plan_code text NOT NULL DEFAULT 'free',
  plan_expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.unidesk_point_wallets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.unidesk_point_wallets FROM anon;
GRANT SELECT ON public.unidesk_point_wallets TO authenticated;

DROP POLICY IF EXISTS "unidesk_point_wallets_owner_read" ON public.unidesk_point_wallets;
CREATE POLICY "unidesk_point_wallets_owner_read"
  ON public.unidesk_point_wallets
  FOR SELECT
  TO authenticated
  USING (owner_id = auth.uid());

-- 2) Immutable Point Ledger (Charges, AI Consumption, Failure Refunds, Bonuses)
CREATE TABLE IF NOT EXISTS public.unidesk_point_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  academy_id uuid,
  delta integer NOT NULL,
  balance_after integer NOT NULL,
  kind text NOT NULL CHECK (kind IN ('charge', 'consume', 'refund', 'bonus')),
  action text NOT NULL DEFAULT '',
  reference_id text,
  memo text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_unidesk_point_ledger_owner_created
  ON public.unidesk_point_ledger (owner_id, created_at DESC);

ALTER TABLE public.unidesk_point_ledger ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.unidesk_point_ledger FROM anon;
GRANT SELECT ON public.unidesk_point_ledger TO authenticated;

DROP POLICY IF EXISTS "unidesk_point_ledger_owner_read" ON public.unidesk_point_ledger;
CREATE POLICY "unidesk_point_ledger_owner_read"
  ON public.unidesk_point_ledger
  FOR SELECT
  TO authenticated
  USING (owner_id = auth.uid());

-- 3) Bank Transfer Payment Requests (Supports Manual Admin Approval + PayAction Webhook Auto-Approval)
CREATE TABLE IF NOT EXISTS public.unidesk_payment_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  owner_email text NOT NULL DEFAULT '',
  academy_id uuid,
  academy_name text NOT NULL DEFAULT '',
  plan_code text NOT NULL,
  plan_name text NOT NULL,
  is_subscription boolean NOT NULL DEFAULT false,
  amount_krw integer NOT NULL CHECK (amount_krw > 0),
  points_granted integer NOT NULL CHECK (points_granted >= 0),
  depositor_name text NOT NULL,
  deposit_code text NOT NULL DEFAULT '',
  receipt_type text NOT NULL DEFAULT 'none' CHECK (receipt_type IN ('none', 'tax_invoice', 'cash_receipt')),
  business_number text NOT NULL DEFAULT '',
  business_name text NOT NULL DEFAULT '',
  receipt_email text NOT NULL DEFAULT '',
  receipt_phone text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'notified', 'approved', 'rejected', 'canceled')),
  admin_note text NOT NULL DEFAULT '',
  approved_by text,
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_unidesk_payment_requests_owner_created
  ON public.unidesk_payment_requests (owner_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_unidesk_payment_requests_status_created
  ON public.unidesk_payment_requests (status, created_at DESC);

ALTER TABLE public.unidesk_payment_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.unidesk_payment_requests FROM anon;
GRANT SELECT, INSERT, UPDATE ON public.unidesk_payment_requests TO authenticated;

DROP POLICY IF EXISTS "unidesk_payment_requests_owner_select" ON public.unidesk_payment_requests;
CREATE POLICY "unidesk_payment_requests_owner_select"
  ON public.unidesk_payment_requests
  FOR SELECT
  TO authenticated
  USING (owner_id = auth.uid());

DROP POLICY IF EXISTS "unidesk_payment_requests_owner_insert" ON public.unidesk_payment_requests;
CREATE POLICY "unidesk_payment_requests_owner_insert"
  ON public.unidesk_payment_requests
  FOR INSERT
  TO authenticated
  WITH CHECK (owner_id = auth.uid() AND status IN ('pending', 'notified'));

DROP POLICY IF EXISTS "unidesk_payment_requests_owner_update" ON public.unidesk_payment_requests;
CREATE POLICY "unidesk_payment_requests_owner_update"
  ON public.unidesk_payment_requests
  FOR UPDATE
  TO authenticated
  USING (owner_id = auth.uid() AND status IN ('pending', 'notified'))
  WITH CHECK (owner_id = auth.uid() AND status IN ('pending', 'notified', 'canceled'));

-- 4) Normalized Problem Bank Table (Separates Heavy Problems & Figures from Workspace JSON Blob)
CREATE TABLE IF NOT EXISTS public.unidesk_problem_bank (
  id text PRIMARY KEY,
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  academy_id uuid,
  source_file_name text NOT NULL DEFAULT '',
  source_label text NOT NULL DEFAULT '',
  grade_label text NOT NULL DEFAULT '고1',
  subject text NOT NULL DEFAULT '',
  unit text NOT NULL DEFAULT '',
  payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_unidesk_problem_bank_owner_created
  ON public.unidesk_problem_bank (owner_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_unidesk_problem_bank_academy_created
  ON public.unidesk_problem_bank (academy_id, created_at DESC)
  WHERE academy_id IS NOT NULL;

ALTER TABLE public.unidesk_problem_bank ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.unidesk_problem_bank FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.unidesk_problem_bank TO authenticated;

DROP POLICY IF EXISTS "unidesk_problem_bank_access" ON public.unidesk_problem_bank;
CREATE POLICY "unidesk_problem_bank_access"
  ON public.unidesk_problem_bank
  FOR ALL
  TO authenticated
  USING (owner_id = auth.uid())
  WITH CHECK (owner_id = auth.uid());

-- 5) Normalized Saved Exam Papers Library Table
CREATE TABLE IF NOT EXISTS public.unidesk_saved_exam_papers (
  id text PRIMARY KEY,
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  academy_id uuid,
  title text NOT NULL DEFAULT '',
  grade_label text NOT NULL DEFAULT '고1',
  payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_unidesk_saved_exam_papers_owner_created
  ON public.unidesk_saved_exam_papers (owner_id, created_at DESC);

ALTER TABLE public.unidesk_saved_exam_papers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.unidesk_saved_exam_papers FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.unidesk_saved_exam_papers TO authenticated;

DROP POLICY IF EXISTS "unidesk_saved_exam_papers_access" ON public.unidesk_saved_exam_papers;
CREATE POLICY "unidesk_saved_exam_papers_access"
  ON public.unidesk_saved_exam_papers
  FOR ALL
  TO authenticated
  USING (owner_id = auth.uid())
  WITH CHECK (owner_id = auth.uid());

-- 6) Supabase Storage Bucket for Problem Figure Images (Eliminates Base64 Bloat)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'unidesk-assets',
  'unidesk-assets',
  true,
  5242880,
  ARRAY['image/png', 'image/jpeg', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "unidesk_assets_public_read" ON storage.objects;
CREATE POLICY "unidesk_assets_public_read"
  ON storage.objects
  FOR SELECT
  TO public
  USING (bucket_id = 'unidesk-assets');

DROP POLICY IF EXISTS "unidesk_assets_owner_write" ON storage.objects;
CREATE POLICY "unidesk_assets_owner_write"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'unidesk-assets' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "unidesk_assets_owner_delete" ON storage.objects;
CREATE POLICY "unidesk_assets_owner_delete"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (bucket_id = 'unidesk-assets' AND (storage.foldername(name))[1] = auth.uid()::text);

-- 7) RPC: Get or Initialize User Point Wallet
CREATE OR REPLACE FUNCTION public.unidesk_get_my_points()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_wallet public.unidesk_point_wallets%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'UNAUTHORIZED');
  END IF;

  INSERT INTO public.unidesk_point_wallets (owner_id, balance, plan_code)
  VALUES (v_uid, 50, 'free')
  ON CONFLICT (owner_id) DO NOTHING;

  SELECT * INTO v_wallet FROM public.unidesk_point_wallets WHERE owner_id = v_uid;

  RETURN jsonb_build_object(
    'ok', true,
    'balance', v_wallet.balance,
    'plan_code', v_wallet.plan_code,
    'plan_expires_at', v_wallet.plan_expires_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.unidesk_get_my_points() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.unidesk_get_my_points() TO authenticated;

-- 8) RPC: Consume Points Atomically + Write Ledger
CREATE OR REPLACE FUNCTION public.unidesk_consume_points(
  p_action text,
  p_points integer,
  p_memo text DEFAULT ''
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_pts integer := GREATEST(0, coalesce(p_points, 0));
  v_balance integer;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = 'PT401';
  END IF;

  INSERT INTO public.unidesk_point_wallets (owner_id, balance, plan_code)
  VALUES (v_uid, 50, 'free')
  ON CONFLICT (owner_id) DO NOTHING;

  SELECT balance INTO v_balance
    FROM public.unidesk_point_wallets
   WHERE owner_id = v_uid
   FOR UPDATE;

  IF v_pts = 0 THEN
    RETURN jsonb_build_object('ok', true, 'balance', v_balance);
  END IF;

  IF v_balance < v_pts THEN
    RAISE EXCEPTION '보유 AI 포인트가 부족합니다. (필요: %P / 보유: %P)', v_pts, v_balance
      USING ERRCODE = 'PT402';
  END IF;

  UPDATE public.unidesk_point_wallets
     SET balance = balance - v_pts,
         updated_at = now()
   WHERE owner_id = v_uid
  RETURNING balance INTO v_balance;

  INSERT INTO public.unidesk_point_ledger (owner_id, delta, balance_after, kind, action, memo)
  VALUES (v_uid, -v_pts, v_balance, 'consume', coalesce(p_action, 'ai'), coalesce(p_memo, ''));

  RETURN jsonb_build_object('ok', true, 'balance', v_balance);
END;
$$;

REVOKE ALL ON FUNCTION public.unidesk_consume_points(text, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.unidesk_consume_points(text, integer, text) TO authenticated;

-- 9) RPC: Refund Points Atomically on Upstream AI Failure
CREATE OR REPLACE FUNCTION public.unidesk_refund_points(
  p_action text,
  p_points integer,
  p_memo text DEFAULT 'AI 처리 실패 자동 환불'
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_pts integer := GREATEST(0, coalesce(p_points, 0));
  v_balance integer;
BEGIN
  IF v_uid IS NULL OR v_pts = 0 THEN
    RETURN jsonb_build_object('ok', false);
  END IF;

  INSERT INTO public.unidesk_point_wallets (owner_id, balance, plan_code)
  VALUES (v_uid, 50, 'free')
  ON CONFLICT (owner_id) DO NOTHING;

  UPDATE public.unidesk_point_wallets
     SET balance = balance + v_pts,
         updated_at = now()
   WHERE owner_id = v_uid
  RETURNING balance INTO v_balance;

  INSERT INTO public.unidesk_point_ledger (owner_id, delta, balance_after, kind, action, memo)
  VALUES (v_uid, v_pts, v_balance, 'refund', coalesce(p_action, 'ai'), coalesce(p_memo, 'AI 처리 실패 자동 환불'));

  RETURN jsonb_build_object('ok', true, 'balance', v_balance);
END;
$$;

REVOKE ALL ON FUNCTION public.unidesk_refund_points(text, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.unidesk_refund_points(text, integer, text) TO authenticated;

-- 10) Admin / Webhook RPC: Approve Bank Transfer Payment Atomically (Service Role Only)
CREATE OR REPLACE FUNCTION public.unidesk_approve_payment_request(
  p_request_id uuid,
  p_approved_by text DEFAULT 'admin',
  p_admin_note text DEFAULT '',
  p_override_points integer DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_req public.unidesk_payment_requests%ROWTYPE;
  v_grant integer;
  v_balance integer;
  v_new_expiry timestamptz;
BEGIN
  SELECT * INTO v_req
    FROM public.unidesk_payment_requests
   WHERE id = p_request_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'NOT_FOUND');
  END IF;

  IF v_req.status = 'approved' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'ALREADY_APPROVED');
  END IF;

  IF v_req.status NOT IN ('pending', 'notified') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'INVALID_STATUS');
  END IF;

  v_grant := GREATEST(0, coalesce(p_override_points, v_req.points_granted));

  INSERT INTO public.unidesk_point_wallets (owner_id, academy_id, balance, plan_code)
  VALUES (v_req.owner_id, v_req.academy_id, 0, 'free')
  ON CONFLICT (owner_id) DO NOTHING;

  IF v_req.is_subscription THEN
    SELECT CASE
      WHEN plan_expires_at IS NOT NULL AND plan_expires_at > now()
        THEN plan_expires_at + interval '30 days'
      ELSE now() + interval '30 days'
    END INTO v_new_expiry
    FROM public.unidesk_point_wallets
    WHERE owner_id = v_req.owner_id;
  END IF;

  UPDATE public.unidesk_point_wallets
     SET balance = balance + v_grant,
         plan_code = CASE WHEN v_req.is_subscription THEN v_req.plan_code ELSE plan_code END,
         plan_expires_at = CASE WHEN v_req.is_subscription THEN v_new_expiry ELSE plan_expires_at END,
         updated_at = now()
   WHERE owner_id = v_req.owner_id
  RETURNING balance INTO v_balance;

  INSERT INTO public.unidesk_point_ledger (
    owner_id, academy_id, delta, balance_after, kind, action, reference_id, memo
  ) VALUES (
    v_req.owner_id,
    v_req.academy_id,
    v_grant,
    v_balance,
    'charge',
    v_req.plan_code,
    v_req.id::text,
    v_req.plan_name || ' 계좌이체 승인 (' || v_req.depositor_name || ')'
  );

  UPDATE public.unidesk_payment_requests
     SET status = 'approved',
         points_granted = v_grant,
         admin_note = coalesce(nullif(trim(p_admin_note), ''), admin_note),
         approved_by = coalesce(p_approved_by, 'admin'),
         approved_at = now(),
         updated_at = now()
   WHERE id = p_request_id;

  RETURN jsonb_build_object(
    'ok', true,
    'request_id', v_req.id,
    'owner_id', v_req.owner_id,
    'points_granted', v_grant,
    'balance', v_balance,
    'plan_expires_at', v_new_expiry
  );
END;
$$;

REVOKE ALL ON FUNCTION public.unidesk_approve_payment_request(uuid, text, text, integer) FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
