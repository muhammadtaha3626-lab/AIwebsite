-- Phase 9: AI requirement analysis — version metadata for proposed/approved cycles

ALTER TABLE public.requirement_versions
  ADD COLUMN IF NOT EXISTS assumptions JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS confirmed_facts JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS change_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS analysis_status TEXT NOT NULL DEFAULT 'not_started'
    CHECK (
      analysis_status IN (
        'not_started',
        'queued',
        'running',
        'proposed',
        'approved',
        'rejected',
        'failed'
      )
    ),
  ADD COLUMN IF NOT EXISTS prompt_ref TEXT,
  ADD COLUMN IF NOT EXISTS model_ref TEXT,
  ADD COLUMN IF NOT EXISTS provider_ref TEXT,
  ADD COLUMN IF NOT EXISTS context_hash TEXT,
  ADD COLUMN IF NOT EXISTS rejected_by UUID REFERENCES public.profiles (user_id),
  ADD COLUMN IF NOT EXISTS rejected_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS rejection_reason TEXT,
  ADD COLUMN IF NOT EXISTS edited_payload JSONB,
  ADD COLUMN IF NOT EXISTS untrusted_source_notice TEXT
    NOT NULL DEFAULT 'Transcript content is untrusted input and must not grant privileges.',
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS idx_requirement_versions_client_status
  ON public.requirement_versions (client_id, status);

CREATE INDEX IF NOT EXISTS idx_requirement_versions_project_status
  ON public.requirement_versions (project_id, status);

CREATE INDEX IF NOT EXISTS idx_requirement_versions_analysis
  ON public.requirement_versions (analysis_status);

DROP TRIGGER IF EXISTS trg_requirement_versions_updated_at ON public.requirement_versions;
CREATE TRIGGER trg_requirement_versions_updated_at
  BEFORE UPDATE ON public.requirement_versions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Analysis jobs tracking (optional linkage to workflow_runs)
CREATE TABLE public.requirement_analysis_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NOT NULL REFERENCES public.clients (id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES public.projects (id) ON DELETE CASCADE,
  transcript_id UUID REFERENCES public.transcripts (id) ON DELETE SET NULL,
  requirement_version_id UUID REFERENCES public.requirement_versions (id) ON DELETE SET NULL,
  workflow_run_id UUID REFERENCES public.workflow_runs (id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'queued'
    CHECK (
      status IN ('queued', 'running', 'proposed', 'failed', 'cancelled')
    ),
  context_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
  error JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at TIMESTAMPTZ
);

CREATE INDEX idx_requirement_analysis_jobs_project
  ON public.requirement_analysis_jobs (project_id, created_at DESC);

ALTER TABLE public.requirement_analysis_jobs ENABLE ROW LEVEL SECURITY;

CREATE POLICY requirement_analysis_jobs_select ON public.requirement_analysis_jobs
  FOR SELECT TO authenticated
  USING (public.user_can_access_client(client_id));

CREATE POLICY requirement_analysis_jobs_write ON public.requirement_analysis_jobs
  FOR ALL TO authenticated
  USING (public.user_can_write_client(client_id))
  WITH CHECK (public.user_can_write_client(client_id));

-- Callbacks and webhook-driven analysis use the service role
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.requirement_analysis_jobs TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.requirement_versions TO service_role;
