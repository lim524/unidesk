-- ============================================================================
-- UNIDESK ChatGPT-Style Multi-Thread Copilot Chat History (Max 50 Threads Cap)
-- Run once in Supabase SQL Editor.
-- ============================================================================
BEGIN;

-- 1. Chat Threads (Date-grouped conversation list with Pin & Auto-Title)
CREATE TABLE IF NOT EXISTS public.unidesk_chat_threads (
  id text PRIMARY KEY,
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL DEFAULT '새 대화',
  pinned boolean NOT NULL DEFAULT false,
  message_count integer NOT NULL DEFAULT 0,
  last_message_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_unidesk_chat_threads_owner_order
  ON public.unidesk_chat_threads (owner_id, pinned DESC, last_message_at DESC);

ALTER TABLE public.unidesk_chat_threads ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "unidesk_chat_threads_owner_all" ON public.unidesk_chat_threads;
CREATE POLICY "unidesk_chat_threads_owner_all"
  ON public.unidesk_chat_threads
  FOR ALL
  TO authenticated
  USING (owner_id = auth.uid())
  WITH CHECK (owner_id = auth.uid());

-- 2. Chat Messages (Per-message incremental rows, cascade-deleted with thread)
CREATE TABLE IF NOT EXISTS public.unidesk_chat_messages (
  id text PRIMARY KEY,
  thread_id text NOT NULL REFERENCES public.unidesk_chat_threads(id) ON DELETE CASCADE,
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('user', 'assistant')),
  content text NOT NULL DEFAULT '',
  attachments jsonb,
  action_logs jsonb,
  model_used text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_unidesk_chat_messages_thread_created
  ON public.unidesk_chat_messages (thread_id, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_unidesk_chat_messages_owner
  ON public.unidesk_chat_messages (owner_id, created_at DESC);

ALTER TABLE public.unidesk_chat_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "unidesk_chat_messages_owner_all" ON public.unidesk_chat_messages;
CREATE POLICY "unidesk_chat_messages_owner_all"
  ON public.unidesk_chat_messages
  FOR ALL
  TO authenticated
  USING (owner_id = auth.uid())
  WITH CHECK (owner_id = auth.uid());

-- 3. Server-Side Quota Enforcement RPC (Default Cap: 50 threads; pinned threads protected)
CREATE OR REPLACE FUNCTION public.unidesk_prune_chat_threads(p_max_threads integer DEFAULT 50)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_total integer;
  v_excess integer;
  v_deleted integer := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT count(*) INTO v_total
  FROM public.unidesk_chat_threads
  WHERE owner_id = v_uid;

  v_excess := v_total - GREATEST(1, p_max_threads);
  IF v_excess <= 0 THEN
    RETURN 0;
  END IF;

  WITH victims AS (
    SELECT id
    FROM public.unidesk_chat_threads
    WHERE owner_id = v_uid
      AND pinned = false
    ORDER BY last_message_at ASC, created_at ASC
    LIMIT v_excess
  )
  DELETE FROM public.unidesk_chat_threads t
  USING victims v
  WHERE t.id = v.id
    AND t.owner_id = v_uid;

  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted;
END;
$$;

REVOKE ALL ON FUNCTION public.unidesk_prune_chat_threads(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.unidesk_prune_chat_threads(integer) TO authenticated;

COMMIT;
