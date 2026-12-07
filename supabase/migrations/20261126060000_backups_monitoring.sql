-- Phase 16: Backups, monitoring, and recovery
-- Retention auto-delete stays disabled until a policy is explicitly approved.

CREATE TABLE IF NOT EXISTS public.backup_retention_policies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  daily_keep INT NOT NULL DEFAULT 30 CHECK (daily_keep >= 0),
  monthly_keep INT NOT NULL DEFAULT 12 CHECK (monthly_keep >= 0),
  -- Hard gate: deletion must never run until approved = true
  approved BOOLEAN NOT NULL DEFAULT false,
  approved_at TIMESTAMPTZ,
  approved_by UUID REFERENCES public.profiles (user_id),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.backup_retention_policies IS
  'Proposed retention (30 daily / 12 monthly). Auto-delete must not run while approved=false.';

CREATE TABLE IF NOT EXISTS public.backup_schedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID REFERENCES public.clients (id) ON DELETE CASCADE,
  project_id UUID REFERENCES public.projects (id) ON DELETE CASCADE,
  website_id UUID REFERENCES public.websites (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  backup_types TEXT[] NOT NULL DEFAULT ARRAY[
    'website_json',
    'elementor_snapshot',
    'wordpress_database',
    'wordpress_files',
    'media_assets'
  ]::TEXT[],
  cron_expression TEXT NOT NULL DEFAULT '0 2 * * *',
  timezone TEXT NOT NULL DEFAULT 'UTC',
  enabled BOOLEAN NOT NULL DEFAULT true,
  storage_target TEXT NOT NULL DEFAULT 'drive_backups'
    CHECK (storage_target IN ('drive_backups', 's3_independent', 'supabase_native', 'mixed')),
  retention_policy_id UUID REFERENCES public.backup_retention_policies (id) ON DELETE SET NULL,
  last_run_at TIMESTAMPTZ,
  next_run_at TIMESTAMPTZ,
  created_by UUID REFERENCES public.profiles (user_id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_backup_schedules_enabled
  ON public.backup_schedules (enabled, next_run_at);

-- Expand backups for status/size/type/manifest/checksums
ALTER TABLE public.backups
  ADD COLUMN IF NOT EXISTS project_id UUID REFERENCES public.projects (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS website_id UUID REFERENCES public.websites (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS schedule_id UUID REFERENCES public.backup_schedules (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS backup_type TEXT NOT NULL DEFAULT 'website_json'
    CHECK (
      backup_type IN (
        'website_json',
        'elementor_snapshot',
        'wordpress_database',
        'wordpress_files',
        'media_assets',
        'supabase_database',
        'pre_publish',
        'full_site',
        'manifest_only'
      )
    ),
  ADD COLUMN IF NOT EXISTS size_bytes BIGINT,
  ADD COLUMN IF NOT EXISTS checksum_sha256 TEXT,
  ADD COLUMN IF NOT EXISTS manifest JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS storage_uri TEXT,
  ADD COLUMN IF NOT EXISTS independent_storage_status TEXT NOT NULL DEFAULT 'not_configured'
    CHECK (
      independent_storage_status IN (
        'not_configured',
        'configured',
        'written',
        'error'
      )
    ),
  ADD COLUMN IF NOT EXISTS verification_status TEXT NOT NULL DEFAULT 'unverified'
    CHECK (
      verification_status IN (
        'unverified',
        'pending',
        'passed',
        'failed',
        'skipped'
      )
    ),
  ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS workflow_run_id UUID REFERENCES public.workflow_runs (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS error JSONB,
  ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES public.profiles (user_id);

ALTER TABLE public.backups DROP CONSTRAINT IF EXISTS backups_status_check;
ALTER TABLE public.backups
  ADD CONSTRAINT backups_status_check
  CHECK (
    status IN (
      'pending',
      'queued',
      'running',
      'succeeded',
      'failed',
      'verifying',
      'cancelled'
    )
  );

CREATE INDEX IF NOT EXISTS idx_backups_website_created
  ON public.backups (website_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_backups_type_status
  ON public.backups (backup_type, status);

CREATE TABLE IF NOT EXISTS public.backup_recovery_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Nullable for platform-level (e.g. supabase_database) disposable drills
  client_id UUID REFERENCES public.clients (id) ON DELETE CASCADE,
  project_id UUID REFERENCES public.projects (id) ON DELETE SET NULL,
  website_id UUID REFERENCES public.websites (id) ON DELETE SET NULL,
  backup_id UUID NOT NULL REFERENCES public.backups (id) ON DELETE RESTRICT,
  environment TEXT NOT NULL DEFAULT 'disposable'
    CHECK (environment IN ('disposable', 'staging', 'production')),
  status TEXT NOT NULL DEFAULT 'requested'
    CHECK (
      status IN (
        'requested',
        'approved',
        'running',
        'succeeded',
        'failed',
        'cancelled'
      )
    ),
  requested_by UUID NOT NULL REFERENCES public.profiles (user_id),
  approved_by UUID REFERENCES public.profiles (user_id),
  notes TEXT,
  result JSONB NOT NULL DEFAULT '{}'::jsonb,
  -- Recovery is never claimed verified until an actual restore test succeeds
  restore_verified BOOLEAN NOT NULL DEFAULT false,
  workflow_run_id UUID REFERENCES public.workflow_runs (id) ON DELETE SET NULL,
  idempotency_key TEXT UNIQUE,
  error JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  started_at TIMESTAMPTZ,
  finished_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_backup_recovery_client
  ON public.backup_recovery_requests (client_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.integration_health_checks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  integration_key TEXT NOT NULL,
  display_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'unknown'
    CHECK (
      status IN (
        'unknown',
        'healthy',
        'degraded',
        'unhealthy',
        'not_configured'
      )
    ),
  checked_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  latency_ms INT,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  sanitised_error TEXT,
  workflow_run_id UUID REFERENCES public.workflow_runs (id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_integration_health_key
  ON public.integration_health_checks (integration_key, checked_at DESC);

-- Agency failure alerts (sanitised; no raw workflow payloads)
CREATE TABLE IF NOT EXISTS public.workflow_failure_alerts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workflow_run_id UUID REFERENCES public.workflow_runs (id) ON DELETE CASCADE,
  client_id UUID REFERENCES public.clients (id) ON DELETE SET NULL,
  project_id UUID REFERENCES public.projects (id) ON DELETE SET NULL,
  workflow_key TEXT NOT NULL,
  correlation_id TEXT,
  sanitised_message TEXT NOT NULL,
  acknowledged BOOLEAN NOT NULL DEFAULT false,
  acknowledged_by UUID REFERENCES public.profiles (user_id),
  acknowledged_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_workflow_failure_alerts_open
  ON public.workflow_failure_alerts (acknowledged, created_at DESC);

ALTER TABLE public.backup_retention_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.backup_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.backup_recovery_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.integration_health_checks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workflow_failure_alerts ENABLE ROW LEVEL SECURITY;

CREATE POLICY backup_retention_agency ON public.backup_retention_policies
  FOR ALL TO authenticated
  USING (public.is_agency_staff())
  WITH CHECK (public.is_agency_admin());

CREATE POLICY backup_schedules_select ON public.backup_schedules
  FOR SELECT TO authenticated
  USING (
    public.is_agency_staff()
    AND (client_id IS NULL OR public.user_can_access_client(client_id))
  );
CREATE POLICY backup_schedules_write ON public.backup_schedules
  FOR ALL TO authenticated
  USING (public.is_agency_admin())
  WITH CHECK (public.is_agency_admin());

CREATE POLICY backup_recovery_select ON public.backup_recovery_requests
  FOR SELECT TO authenticated
  USING (
    public.is_agency_staff()
    AND (client_id IS NULL OR public.user_can_access_client(client_id))
  );
CREATE POLICY backup_recovery_write ON public.backup_recovery_requests
  FOR ALL TO authenticated
  USING (
    public.is_agency_admin()
    AND (client_id IS NULL OR public.user_can_write_client(client_id))
  )
  WITH CHECK (
    public.is_agency_admin()
    AND (client_id IS NULL OR public.user_can_write_client(client_id))
  );

CREATE POLICY integration_health_agency ON public.integration_health_checks
  FOR ALL TO authenticated
  USING (public.is_agency_staff())
  WITH CHECK (public.is_agency_staff());

CREATE POLICY workflow_failure_alerts_agency ON public.workflow_failure_alerts
  FOR ALL TO authenticated
  USING (public.is_agency_staff())
  WITH CHECK (public.is_agency_staff());

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.backup_retention_policies TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.backup_schedules TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.backup_recovery_requests TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.integration_health_checks TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.workflow_failure_alerts TO service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.backups TO service_role;
