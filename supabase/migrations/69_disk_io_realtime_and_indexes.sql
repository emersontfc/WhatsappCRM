-- 69_disk_io_realtime_and_indexes.sql
-- Relieves Supabase Free/Nano Disk IO, WAL bloat, and sequential scans.
-- SAFE & IDEMPOTENT: does NOT drop public.whatsapp_sessions or delete any data.

-- 1. Remove public.whatsapp_sessions from supabase_realtime publication (if present)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'whatsapp_sessions'
  ) THEN
    ALTER PUBLICATION supabase_realtime DROP TABLE public.whatsapp_sessions;
    RAISE NOTICE 'Removed public.whatsapp_sessions from supabase_realtime publication.';
  ELSE
    RAISE NOTICE 'public.whatsapp_sessions is not in supabase_realtime publication (nothing to do).';
  END IF;
END $$;

-- 2. Partial indexes to eliminate sequential scans in scheduler polling
DO $$
BEGIN
  IF to_regclass('public.scheduled_status') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_scheduled_status_pending_due
      ON public.scheduled_status (scheduled_at, retry_at)
      WHERE status = 'pending';
  END IF;

  IF to_regclass('public.scheduled_messages') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_scheduled_messages_pending_due
      ON public.scheduled_messages (scheduled_at, retry_at)
      WHERE status = 'pending';
  END IF;

  IF to_regclass('public.agentx_group_hours') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_agentx_group_hours_user_active
      ON public.agentx_group_hours (user_id, enabled)
      WHERE enabled = true;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'messages' AND column_name = 'timestamp'
  ) THEN
    CREATE INDEX IF NOT EXISTS idx_messages_user_timestamp_desc
      ON public.messages (user_id, "timestamp" DESC);
  ELSIF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'messages' AND column_name = 'created_at'
  ) THEN
    CREATE INDEX IF NOT EXISTS idx_messages_user_created_at_desc
      ON public.messages (user_id, created_at DESC);
  END IF;
END $$;

-- 3. Reclaim dead tuples on public.whatsapp_sessions after stopping session_data upserts
-- (Run manually in SQL Editor outside a transaction if needed):
--   VACUUM (ANALYZE) public.whatsapp_sessions;
