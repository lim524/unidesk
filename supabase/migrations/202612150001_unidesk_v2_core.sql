-- UNIDESK v2 Core Migration
-- Compatible with existing cosmath_* multi-tenant workspaces (cosmath_current_academy_id()).
BEGIN;

-- 1) Extend existing classes & students for Today Hub scheduling & Kakao dispatch
DO $$
BEGIN
  IF to_regclass('public.cosmath_classes') IS NOT NULL THEN
    ALTER TABLE public.cosmath_classes
      ADD COLUMN IF NOT EXISTS schedule_days smallint[] NOT NULL DEFAULT '{}',
      ADD COLUMN IF NOT EXISTS default_template_id uuid,
      ADD COLUMN IF NOT EXISTS notes text NOT NULL DEFAULT '';
  END IF;

  IF to_regclass('public.cosmath_students') IS NOT NULL THEN
    ALTER TABLE public.cosmath_students
      ADD COLUMN IF NOT EXISTS parent_kakao_name text NOT NULL DEFAULT '',
      ADD COLUMN IF NOT EXISTS parent_phone text NOT NULL DEFAULT '',
      ADD COLUMN IF NOT EXISTS school_name text NOT NULL DEFAULT '',
      ADD COLUMN IF NOT EXISTS tags text[] NOT NULL DEFAULT '{}',
      ADD COLUMN IF NOT EXISTS ai_memo text NOT NULL DEFAULT '';
  END IF;
END $$;

-- 2) Universal Templates (Student Reports, Exam Analysis, Notices, Seasonal Greetings, Covers)
CREATE TABLE IF NOT EXISTS public.unidesk_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  academy_id uuid NOT NULL DEFAULT public.cosmath_current_academy_id()
    REFERENCES public.cosmath_academies(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 120),
  description text NOT NULL DEFAULT '',
  category text NOT NULL DEFAULT 'student_report'
    CHECK (category IN ('student_report', 'exam_analysis', 'notice_poster', 'seasonal_greeting', 'exam_cover', 'other')),
  render_mode text NOT NULL DEFAULT 'blocks' CHECK (render_mode IN ('blocks', 'layers')),
  format text NOT NULL DEFAULT 'mobile_card'
    CHECK (format IN ('mobile_card', 'square_card', 'a4_portrait', 'a4_landscape')),
  source_reference_url text,
  dsl_json jsonb NOT NULL,
  assets_json jsonb NOT NULL DEFAULT '[]',
  is_default boolean NOT NULL DEFAULT false,
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 3) Generated Documents / Reports
CREATE TABLE IF NOT EXISTS public.unidesk_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  academy_id uuid NOT NULL DEFAULT public.cosmath_current_academy_id()
    REFERENCES public.cosmath_academies(id) ON DELETE CASCADE,
  template_id uuid NOT NULL REFERENCES public.unidesk_templates(id) ON DELETE RESTRICT,
  student_id text,
  title text NOT NULL DEFAULT '',
  period_start date,
  period_end date,
  bound_data_json jsonb NOT NULL DEFAULT '{}',
  custom_fields_json jsonb NOT NULL DEFAULT '{}',
  ai_feedback text NOT NULL DEFAULT '',
  rendered_image_urls text[] NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'ready', 'queued', 'sent')),
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 4) AI Generated / Twin Problems & Exam Sets
CREATE TABLE IF NOT EXISTS public.unidesk_problems (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  academy_id uuid NOT NULL DEFAULT public.cosmath_current_academy_id()
    REFERENCES public.cosmath_academies(id) ON DELETE CASCADE,
  title text NOT NULL DEFAULT '',
  grade smallint NOT NULL DEFAULT 1 CHECK (grade BETWEEN 1 AND 3),
  subject text NOT NULL DEFAULT '공통수학',
  unit text NOT NULL DEFAULT '',
  difficulty text NOT NULL DEFAULT '중' CHECK (difficulty IN ('하', '중', '상', '킬러')),
  points text NOT NULL DEFAULT '4점',
  source_kind text NOT NULL DEFAULT 'twin' CHECK (source_kind IN ('twin', 'modified', 'original', 'ocr', 'clinic')),
  source_origin_json jsonb,
  question text NOT NULL,
  box_content text NOT NULL DEFAULT '',
  choices jsonb NOT NULL DEFAULT '[]',
  answer text NOT NULL DEFAULT '',
  solution text NOT NULL DEFAULT '',
  figure_svg text,
  figure_image_url text,
  verification_status text NOT NULL DEFAULT 'pending'
    CHECK (verification_status IN ('pending', 'verified', 'warning', 'manual_checked')),
  verification_log jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.unidesk_problem_sets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  academy_id uuid NOT NULL DEFAULT public.cosmath_current_academy_id()
    REFERENCES public.cosmath_academies(id) ON DELETE CASCADE,
  title text NOT NULL,
  kind text NOT NULL DEFAULT 'exam' CHECK (kind IN ('exam', 'clinic', 'homework', 'mock')),
  problem_ids uuid[] NOT NULL DEFAULT '{}',
  paper_style_json jsonb NOT NULL DEFAULT '{}',
  target_class_id uuid REFERENCES public.cosmath_classes(id) ON DELETE SET NULL,
  target_student_ids text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 5) Global AI Copilot Threads, Messages, and Action Audit/Undo Logs
CREATE TABLE IF NOT EXISTS public.unidesk_ai_threads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  academy_id uuid NOT NULL DEFAULT public.cosmath_current_academy_id()
    REFERENCES public.cosmath_academies(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL DEFAULT '새 대화',
  pinned_context jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.unidesk_ai_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id uuid NOT NULL REFERENCES public.unidesk_ai_threads(id) ON DELETE CASCADE,
  academy_id uuid NOT NULL DEFAULT public.cosmath_current_academy_id(),
  role text NOT NULL CHECK (role IN ('user', 'assistant', 'tool')),
  content text NOT NULL DEFAULT '',
  attachments_json jsonb NOT NULL DEFAULT '[]',
  tool_calls_json jsonb NOT NULL DEFAULT '[]',
  model_used text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.unidesk_ai_action_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  academy_id uuid NOT NULL DEFAULT public.cosmath_current_academy_id()
    REFERENCES public.cosmath_academies(id) ON DELETE CASCADE,
  thread_id uuid REFERENCES public.unidesk_ai_threads(id) ON DELETE SET NULL,
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  tool_name text NOT NULL,
  permission_tier smallint NOT NULL CHECK (permission_tier IN (1, 2, 3)),
  status text NOT NULL CHECK (status IN ('pending_approval', 'applied', 'reverted', 'rejected', 'failed')),
  summary text NOT NULL,
  args_json jsonb NOT NULL DEFAULT '{}',
  before_snapshot jsonb,
  after_snapshot jsonb,
  reverted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 6) Kakao Auto-Send Queue & PC Desktop Bridge Devices
CREATE TABLE IF NOT EXISTS public.unidesk_kakao_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  academy_id uuid NOT NULL DEFAULT public.cosmath_current_academy_id()
    REFERENCES public.cosmath_academies(id) ON DELETE CASCADE,
  batch_id uuid NOT NULL,
  student_id text,
  document_id uuid REFERENCES public.unidesk_documents(id) ON DELETE SET NULL,
  recipient_name text NOT NULL,
  message_text text NOT NULL DEFAULT '',
  attachment_urls text[] NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'approved', 'sending', 'sent', 'failed', 'canceled')),
  scheduled_at timestamptz,
  sent_at timestamptz,
  error_message text NOT NULL DEFAULT '',
  retry_count smallint NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.unidesk_bridge_devices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  academy_id uuid NOT NULL DEFAULT public.cosmath_current_academy_id()
    REFERENCES public.cosmath_academies(id) ON DELETE CASCADE,
  device_name text NOT NULL DEFAULT '학원 데스크 PC',
  token_hash text NOT NULL UNIQUE,
  app_version text NOT NULL DEFAULT '',
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- RLS Policies
DO $$
DECLARE tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'unidesk_templates',
    'unidesk_documents',
    'unidesk_problems',
    'unidesk_problem_sets',
    'unidesk_ai_threads',
    'unidesk_ai_messages',
    'unidesk_ai_action_logs',
    'unidesk_kakao_jobs',
    'unidesk_bridge_devices'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon', tbl);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I_academy_access ON public.%I', tbl, tbl);
    EXECUTE format(
      'CREATE POLICY %I_academy_access ON public.%I FOR ALL TO authenticated USING (academy_id = public.cosmath_current_academy_id()) WITH CHECK (academy_id = public.cosmath_current_academy_id())',
      tbl, tbl
    );
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';
COMMIT;
