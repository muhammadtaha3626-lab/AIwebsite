-- Phase 4: domain tables (projects through audit_logs)

CREATE TABLE public.projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NOT NULL REFERENCES public.clients (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'paused', 'archived')),
  staging_site_url TEXT,
  production_site_url TEXT,
  wordpress_site_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.meetings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NOT NULL REFERENCES public.clients (id) ON DELETE CASCADE,
  project_id UUID REFERENCES public.projects (id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'manual'
    CHECK (source IN ('google_meet', 'zoom', 'teams', 'manual')),
  scheduled_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'scheduled'
    CHECK (status IN ('scheduled', 'completed', 'cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.transcripts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID REFERENCES public.clients (id) ON DELETE CASCADE,
  project_id UUID REFERENCES public.projects (id) ON DELETE SET NULL,
  meeting_id UUID REFERENCES public.meetings (id) ON DELETE SET NULL,
  source TEXT NOT NULL
    CHECK (source IN ('google_meet', 'zoom', 'teams', 'manual')),
  external_ref TEXT,
  original_drive_file_id TEXT,
  storage_path TEXT,
  content_hash TEXT,
  captured_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'stored'
    CHECK (status IN ('stored', 'needs_review', 'linked', 'processed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.client_files (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NOT NULL REFERENCES public.clients (id) ON DELETE CASCADE,
  project_id UUID REFERENCES public.projects (id) ON DELETE SET NULL,
  uploaded_by UUID REFERENCES public.profiles (user_id),
  purpose TEXT NOT NULL DEFAULT 'general',
  file_name TEXT NOT NULL,
  mime_type TEXT,
  size_bytes BIGINT,
  drive_file_id TEXT,
  storage_path TEXT,
  scan_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (scan_status IN ('pending', 'clean', 'quarantined', 'rejected')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.requirement_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NOT NULL REFERENCES public.clients (id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES public.projects (id) ON DELETE CASCADE,
  version_number INT NOT NULL,
  parent_version_id UUID REFERENCES public.requirement_versions (id),
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'pending_review', 'approved', 'superseded')),
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  source_transcript_ids UUID[] NOT NULL DEFAULT '{}',
  conflicts JSONB NOT NULL DEFAULT '[]'::jsonb,
  missing_information JSONB NOT NULL DEFAULT '[]'::jsonb,
  approved_by UUID REFERENCES public.profiles (user_id),
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (project_id, version_number)
);

CREATE TABLE public.brand_blueprints (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NOT NULL REFERENCES public.clients (id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES public.projects (id) ON DELETE CASCADE,
  version_number INT NOT NULL,
  parent_version_id UUID REFERENCES public.brand_blueprints (id),
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'pending_review', 'approved', 'superseded')),
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  approved_by UUID REFERENCES public.profiles (user_id),
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (project_id, version_number)
);

-- Non-secret provider catalogue / enablement. API keys live in n8n.
CREATE TABLE public.ai_provider_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider TEXT NOT NULL
    CHECK (provider IN ('openai', 'gemini', 'anthropic')),
  model TEXT NOT NULL,
  display_name TEXT NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (provider, model)
);

CREATE TABLE public.ai_generation_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NOT NULL REFERENCES public.clients (id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES public.projects (id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  prompt_version TEXT,
  status TEXT NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'running', 'succeeded', 'failed', 'cancelled')),
  idempotency_key TEXT UNIQUE,
  input_refs JSONB NOT NULL DEFAULT '{}'::jsonb,
  token_usage JSONB,
  error JSONB,
  n8n_execution_id TEXT,
  created_by UUID REFERENCES public.profiles (user_id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at TIMESTAMPTZ
);

CREATE TABLE public.websites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NOT NULL REFERENCES public.clients (id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES public.projects (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  staging_url TEXT,
  production_url TEXT,
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'staging', 'production', 'archived')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.website_pages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NOT NULL REFERENCES public.clients (id) ON DELETE CASCADE,
  website_id UUID NOT NULL REFERENCES public.websites (id) ON DELETE CASCADE,
  slug TEXT NOT NULL,
  title TEXT NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (website_id, slug)
);

CREATE TABLE public.website_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NOT NULL REFERENCES public.clients (id) ON DELETE CASCADE,
  website_id UUID NOT NULL REFERENCES public.websites (id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES public.projects (id) ON DELETE CASCADE,
  version_number INT NOT NULL,
  parent_version_id UUID REFERENCES public.website_versions (id),
  source_version_id UUID REFERENCES public.website_versions (id),
  origin TEXT NOT NULL DEFAULT 'ai_generate'
    CHECK (origin IN ('ai_generate', 'elementor_sync', 'restore', 'import', 'manual')),
  provider TEXT,
  model TEXT,
  prompt_ref TEXT,
  transcript_refs UUID[] NOT NULL DEFAULT '{}',
  requirement_version_id UUID REFERENCES public.requirement_versions (id),
  website_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  elementor_data JSONB,
  design_tokens JSONB NOT NULL DEFAULT '{}'::jsonb,
  styling_settings JSONB NOT NULL DEFAULT '{}'::jsonb,
  asset_refs JSONB NOT NULL DEFAULT '[]'::jsonb,
  content_hash TEXT NOT NULL,
  preview_screenshot_refs JSONB NOT NULL DEFAULT '[]'::jsonb,
  object_storage_snapshot_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (website_id, version_number)
);

CREATE TABLE public.version_assets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NOT NULL REFERENCES public.clients (id) ON DELETE CASCADE,
  website_version_id UUID NOT NULL REFERENCES public.website_versions (id) ON DELETE CASCADE,
  asset_kind TEXT NOT NULL,
  storage_key TEXT,
  drive_file_id TEXT,
  content_hash TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.revision_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NOT NULL REFERENCES public.clients (id) ON DELETE CASCADE,
  website_version_id UUID REFERENCES public.website_versions (id) ON DELETE SET NULL,
  project_id UUID REFERENCES public.projects (id) ON DELETE SET NULL,
  requested_by UUID REFERENCES public.profiles (user_id),
  summary TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'in_progress', 'resolved', 'dismissed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at TIMESTAMPTZ
);

CREATE TABLE public.feedback (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NOT NULL REFERENCES public.clients (id) ON DELETE CASCADE,
  website_version_id UUID REFERENCES public.website_versions (id) ON DELETE SET NULL,
  author_user_id UUID REFERENCES public.profiles (user_id),
  body TEXT NOT NULL,
  rating INT CHECK (rating IS NULL OR (rating BETWEEN 1 AND 5)),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.approvals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NOT NULL REFERENCES public.clients (id) ON DELETE CASCADE,
  website_version_id UUID NOT NULL REFERENCES public.website_versions (id) ON DELETE CASCADE,
  content_hash TEXT NOT NULL,
  approver_user_id UUID REFERENCES public.profiles (user_id),
  scope TEXT NOT NULL
    CHECK (scope IN ('client_content', 'agency_publish')),
  status TEXT NOT NULL DEFAULT 'approved'
    CHECK (status IN ('approved', 'revoked', 'invalidated')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.workflow_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID REFERENCES public.clients (id) ON DELETE SET NULL,
  workflow_key TEXT NOT NULL,
  n8n_execution_id TEXT,
  status TEXT NOT NULL DEFAULT 'running'
    CHECK (status IN ('running', 'succeeded', 'failed', 'cancelled')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at TIMESTAMPTZ,
  summary JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE TABLE public.workflow_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workflow_run_id UUID NOT NULL REFERENCES public.workflow_runs (id) ON DELETE CASCADE,
  client_id UUID REFERENCES public.clients (id) ON DELETE SET NULL,
  event_type TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.qa_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NOT NULL REFERENCES public.clients (id) ON DELETE CASCADE,
  website_version_id UUID NOT NULL REFERENCES public.website_versions (id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'passed', 'failed', 'cancelled')),
  checks JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.backups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID REFERENCES public.clients (id) ON DELETE SET NULL,
  scope TEXT NOT NULL,
  storage_target TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'running', 'succeeded', 'failed')),
  integrity JSONB NOT NULL DEFAULT '{}'::jsonb,
  n8n_execution_id TEXT,
  retention_policy_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ
);

-- Agency-only integration configuration metadata (no secrets).
CREATE TABLE public.integration_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  integration_key TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'not_configured'
    CHECK (status IN ('not_configured', 'configured', 'error')),
  config JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_by UUID REFERENCES public.profiles (user_id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id UUID REFERENCES public.profiles (user_id),
  client_id UUID REFERENCES public.clients (id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  resource_type TEXT,
  resource_id TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Indexes
CREATE INDEX idx_projects_client ON public.projects (client_id);
CREATE INDEX idx_meetings_client ON public.meetings (client_id);
CREATE INDEX idx_transcripts_client ON public.transcripts (client_id);
CREATE INDEX idx_client_files_client ON public.client_files (client_id);
CREATE INDEX idx_requirement_versions_client ON public.requirement_versions (client_id);
CREATE INDEX idx_brand_blueprints_client ON public.brand_blueprints (client_id);
CREATE INDEX idx_ai_generation_jobs_client ON public.ai_generation_jobs (client_id);
CREATE INDEX idx_websites_client ON public.websites (client_id);
CREATE INDEX idx_website_pages_client ON public.website_pages (client_id);
CREATE INDEX idx_website_versions_client ON public.website_versions (client_id);
CREATE INDEX idx_website_versions_hash ON public.website_versions (content_hash);
CREATE INDEX idx_version_assets_client ON public.version_assets (client_id);
CREATE INDEX idx_revision_requests_client ON public.revision_requests (client_id);
CREATE INDEX idx_feedback_client ON public.feedback (client_id);
CREATE INDEX idx_approvals_client ON public.approvals (client_id);
CREATE INDEX idx_workflow_runs_client ON public.workflow_runs (client_id);
CREATE INDEX idx_workflow_events_run ON public.workflow_events (workflow_run_id);
CREATE INDEX idx_qa_reports_client ON public.qa_reports (client_id);
CREATE INDEX idx_backups_client ON public.backups (client_id);
CREATE INDEX idx_audit_logs_client ON public.audit_logs (client_id);
CREATE INDEX idx_audit_logs_actor ON public.audit_logs (actor_user_id);

CREATE TRIGGER trg_projects_updated_at
  BEFORE UPDATE ON public.projects
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_meetings_updated_at
  BEFORE UPDATE ON public.meetings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_websites_updated_at
  BEFORE UPDATE ON public.websites
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_website_pages_updated_at
  BEFORE UPDATE ON public.website_pages
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_ai_provider_settings_updated_at
  BEFORE UPDATE ON public.ai_provider_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
