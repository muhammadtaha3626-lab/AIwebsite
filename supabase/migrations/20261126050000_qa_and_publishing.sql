-- Phase 15: Quality assurance and gated publishing

-- Version lifecycle (approval / QA / publish states)
ALTER TABLE public.website_versions
  ADD COLUMN IF NOT EXISTS lifecycle_status TEXT NOT NULL DEFAULT 'draft'
    CHECK (
      lifecycle_status IN (
        'draft',
        'generated',
        'qa_pending',
        'qa_failed',
        'agency_review',
        'client_review',
        'client_approved',
        'ready_to_publish',
        'publishing',
        'published',
        'publishing_failed'
      )
    );

CREATE INDEX IF NOT EXISTS idx_website_versions_lifecycle
  ON public.website_versions (website_id, lifecycle_status);

COMMENT ON COLUMN public.website_versions.lifecycle_status IS
  'QA and publishing state machine. Publish requires ready_to_publish + matching approvals/hash.';

-- Expand QA reports
ALTER TABLE public.qa_reports
  ADD COLUMN IF NOT EXISTS website_id UUID REFERENCES public.websites (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS project_id UUID REFERENCES public.projects (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS content_hash TEXT,
  ADD COLUMN IF NOT EXISTS target_url TEXT,
  ADD COLUMN IF NOT EXISTS summary JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS passed_checks JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS failed_checks JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS warnings JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS required_corrections JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS screenshot_refs JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS runner_meta JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS workflow_run_id UUID REFERENCES public.workflow_runs (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS started_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS finished_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES public.profiles (user_id);

ALTER TABLE public.qa_reports DROP CONSTRAINT IF EXISTS qa_reports_status_check;
ALTER TABLE public.qa_reports
  ADD CONSTRAINT qa_reports_status_check
  CHECK (
    status IN (
      'pending',
      'queued',
      'running',
      'passed',
      'failed',
      'cancelled',
      'error'
    )
  );

-- QA jobs (n8n-coordinated; long Playwright work runs in qa-runner)
CREATE TABLE IF NOT EXISTS public.qa_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NOT NULL REFERENCES public.clients (id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES public.projects (id) ON DELETE CASCADE,
  website_id UUID NOT NULL REFERENCES public.websites (id) ON DELETE CASCADE,
  website_version_id UUID NOT NULL REFERENCES public.website_versions (id) ON DELETE CASCADE,
  qa_report_id UUID REFERENCES public.qa_reports (id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'queued'
    CHECK (
      status IN (
        'queued',
        'running',
        'succeeded',
        'failed',
        'cancelled'
      )
    ),
  target_url TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  idempotency_key TEXT UNIQUE,
  workflow_run_id UUID REFERENCES public.workflow_runs (id) ON DELETE SET NULL,
  error JSONB,
  created_by UUID REFERENCES public.profiles (user_id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_qa_jobs_website
  ON public.qa_jobs (website_id, created_at DESC);

-- Publishing jobs with pre-publish backup + rollback
CREATE TABLE IF NOT EXISTS public.publish_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NOT NULL REFERENCES public.clients (id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES public.projects (id) ON DELETE CASCADE,
  website_id UUID NOT NULL REFERENCES public.websites (id) ON DELETE CASCADE,
  website_version_id UUID NOT NULL REFERENCES public.website_versions (id),
  content_hash TEXT NOT NULL,
  environment TEXT NOT NULL DEFAULT 'production'
    CHECK (environment IN ('staging', 'production')),
  status TEXT NOT NULL DEFAULT 'queued'
    CHECK (
      status IN (
        'queued',
        'authorising',
        'backing_up',
        'publishing',
        'verifying',
        'succeeded',
        'failed',
        'rolled_back',
        'cancelled'
      )
    ),
  client_approval_id UUID REFERENCES public.approvals (id) ON DELETE SET NULL,
  agency_approval_id UUID REFERENCES public.approvals (id) ON DELETE SET NULL,
  qa_report_id UUID REFERENCES public.qa_reports (id) ON DELETE SET NULL,
  backup_id UUID REFERENCES public.backups (id) ON DELETE SET NULL,
  workflow_run_id UUID REFERENCES public.workflow_runs (id) ON DELETE SET NULL,
  idempotency_key TEXT UNIQUE,
  verification JSONB NOT NULL DEFAULT '{}'::jsonb,
  rollback JSONB NOT NULL DEFAULT '{}'::jsonb,
  error JSONB,
  created_by UUID NOT NULL REFERENCES public.profiles (user_id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_publish_jobs_website
  ON public.publish_jobs (website_id, created_at DESC);

-- Mirror lifecycle on websites for dashboard filtering
ALTER TABLE public.websites
  ADD COLUMN IF NOT EXISTS lifecycle_status TEXT NOT NULL DEFAULT 'draft'
    CHECK (
      lifecycle_status IN (
        'draft',
        'generated',
        'qa_pending',
        'qa_failed',
        'agency_review',
        'client_review',
        'client_approved',
        'ready_to_publish',
        'publishing',
        'published',
        'publishing_failed'
      )
    );

ALTER TABLE public.qa_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.publish_jobs ENABLE ROW LEVEL SECURITY;

CREATE POLICY qa_jobs_select ON public.qa_jobs
  FOR SELECT TO authenticated
  USING (public.user_can_access_client(client_id));

CREATE POLICY qa_jobs_write ON public.qa_jobs
  FOR ALL TO authenticated
  USING (public.user_can_write_client(client_id))
  WITH CHECK (public.user_can_write_client(client_id));

CREATE POLICY publish_jobs_select ON public.publish_jobs
  FOR SELECT TO authenticated
  USING (public.user_can_access_client(client_id));

CREATE POLICY publish_jobs_write ON public.publish_jobs
  FOR ALL TO authenticated
  USING (public.user_can_write_client(client_id))
  WITH CHECK (public.user_can_write_client(client_id));

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.qa_jobs TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.publish_jobs TO service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.qa_reports TO service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.backups TO service_role;
GRANT SELECT, UPDATE ON TABLE public.website_versions TO service_role;
GRANT SELECT, UPDATE ON TABLE public.websites TO service_role;
