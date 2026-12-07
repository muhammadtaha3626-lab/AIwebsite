-- Phase 12: Immutable website version history and restoration

ALTER TABLE public.website_versions
  ADD COLUMN IF NOT EXISTS restored_from_version_id UUID
    REFERENCES public.website_versions (id),
  ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES public.profiles (user_id),
  ADD COLUMN IF NOT EXISTS content_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS asset_manifest JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS dependency_manifest JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS integrity_checksum TEXT,
  ADD COLUMN IF NOT EXISTS snapshot_drive_file_id TEXT,
  ADD COLUMN IF NOT EXISTS snapshot_storage_path TEXT,
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT,
  ADD COLUMN IF NOT EXISTS generation_job_id UUID
    REFERENCES public.ai_generation_jobs (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS immutable BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS notes TEXT;

-- Backfill integrity checksum from content_hash where missing
UPDATE public.website_versions
SET integrity_checksum = content_hash
WHERE integrity_checksum IS NULL;

ALTER TABLE public.website_versions
  ALTER COLUMN integrity_checksum SET NOT NULL;

-- Prevent duplicate versions on workflow retries
CREATE UNIQUE INDEX IF NOT EXISTS idx_website_versions_idempotency
  ON public.website_versions (website_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_website_versions_website_created
  ON public.website_versions (website_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_website_versions_restored_from
  ON public.website_versions (restored_from_version_id);

-- Current + published pointers (never delete older versions)
ALTER TABLE public.websites
  ADD COLUMN IF NOT EXISTS published_version_id UUID
    REFERENCES public.website_versions (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS current_version_id UUID
    REFERENCES public.website_versions (id) ON DELETE SET NULL;

-- Align current_version_id with active_version_id when present
UPDATE public.websites
SET current_version_id = active_version_id
WHERE current_version_id IS NULL AND active_version_id IS NOT NULL;

COMMENT ON COLUMN public.website_versions.immutable IS
  'Snapshots are immutable. Feedback/QA/approvals are related records only.';

COMMENT ON COLUMN public.website_versions.restored_from_version_id IS
  'When origin=restore, the snapshot that was restored. Never AI-regenerated.';

-- Transactional sequential version allocation (locks website row)
CREATE OR REPLACE FUNCTION public.allocate_website_version_number(p_website_id UUID)
RETURNS INT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  next_num INT;
BEGIN
  PERFORM 1 FROM public.websites WHERE id = p_website_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'website not found: %', p_website_id;
  END IF;

  SELECT COALESCE(MAX(version_number), 0) + 1
  INTO next_num
  FROM public.website_versions
  WHERE website_id = p_website_id;

  RETURN next_num;
END;
$$;

REVOKE ALL ON FUNCTION public.allocate_website_version_number(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.allocate_website_version_number(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.allocate_website_version_number(UUID) TO service_role;

-- Restoration jobs (new version created; never overwrite)
CREATE TABLE IF NOT EXISTS public.version_restore_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NOT NULL REFERENCES public.clients (id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES public.projects (id) ON DELETE CASCADE,
  website_id UUID NOT NULL REFERENCES public.websites (id) ON DELETE CASCADE,
  source_version_id UUID NOT NULL REFERENCES public.website_versions (id),
  result_version_id UUID REFERENCES public.website_versions (id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'queued'
    CHECK (
      status IN (
        'queued',
        'running',
        'integrity_ok',
        'restoring_staging',
        'qa_pending',
        'awaiting_approval',
        'succeeded',
        'failed',
        'cancelled'
      )
    ),
  idempotency_key TEXT UNIQUE,
  integrity JSONB NOT NULL DEFAULT '{}'::jsonb,
  workflow_run_id UUID REFERENCES public.workflow_runs (id) ON DELETE SET NULL,
  qa_report_id UUID REFERENCES public.qa_reports (id) ON DELETE SET NULL,
  approval_id UUID REFERENCES public.approvals (id) ON DELETE SET NULL,
  error JSONB,
  created_by UUID REFERENCES public.profiles (user_id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_version_restore_jobs_website
  ON public.version_restore_jobs (website_id, created_at DESC);

ALTER TABLE public.version_restore_jobs ENABLE ROW LEVEL SECURITY;

CREATE POLICY version_restore_jobs_select ON public.version_restore_jobs
  FOR SELECT TO authenticated
  USING (public.user_can_access_client(client_id));

CREATE POLICY version_restore_jobs_write ON public.version_restore_jobs
  FOR ALL TO authenticated
  USING (public.user_can_write_client(client_id))
  WITH CHECK (public.user_can_write_client(client_id));

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.version_restore_jobs TO service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.website_versions TO service_role;
GRANT SELECT, INSERT ON TABLE public.version_assets TO service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.qa_reports TO service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.approvals TO service_role;
