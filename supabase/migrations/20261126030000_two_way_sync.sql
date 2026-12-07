-- Phase 13: Two-way AI ↔ Elementor synchronisation (supported components only)

-- Change / sync event log (immutable audit of sync attempts)
CREATE TABLE IF NOT EXISTS public.website_sync_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NOT NULL REFERENCES public.clients (id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES public.projects (id) ON DELETE CASCADE,
  website_id UUID NOT NULL REFERENCES public.websites (id) ON DELETE CASCADE,
  change_source TEXT NOT NULL
    CHECK (
      change_source IN (
        'elementor',
        'ai',
        'agency',
        'system',
        'conflict_resolution'
      )
    ),
  base_version_id UUID REFERENCES public.website_versions (id) ON DELETE SET NULL,
  current_version_id UUID REFERENCES public.website_versions (id) ON DELETE SET NULL,
  result_version_id UUID REFERENCES public.website_versions (id) ON DELETE SET NULL,
  component_ids TEXT[] NOT NULL DEFAULT '{}',
  changed_fields JSONB NOT NULL DEFAULT '[]'::jsonb,
  content_hash TEXT,
  editor_identity JSONB NOT NULL DEFAULT '{}'::jsonb,
  elementor_export JSONB,
  patches JSONB NOT NULL DEFAULT '[]'::jsonb,
  status TEXT NOT NULL DEFAULT 'accepted'
    CHECK (
      status IN (
        'accepted',
        'merged',
        'conflict',
        'rejected',
        'blocked_unsupported',
        'duplicate',
        'loop_suppressed',
        'failed'
      )
    ),
  idempotency_key TEXT,
  suppress_token TEXT,
  workflow_run_id UUID REFERENCES public.workflow_runs (id) ON DELETE SET NULL,
  notes TEXT,
  created_by UUID REFERENCES public.profiles (user_id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_website_sync_events_idempotency
  ON public.website_sync_events (website_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_website_sync_events_website
  ON public.website_sync_events (website_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_website_sync_events_status
  ON public.website_sync_events (status, created_at DESC);

COMMENT ON TABLE public.website_sync_events IS
  'Supported-component sync change records. Not universal Elementor compatibility.';

-- Human conflict resolution queue
CREATE TABLE IF NOT EXISTS public.website_sync_conflicts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NOT NULL REFERENCES public.clients (id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES public.projects (id) ON DELETE CASCADE,
  website_id UUID NOT NULL REFERENCES public.websites (id) ON DELETE CASCADE,
  sync_event_id UUID REFERENCES public.website_sync_events (id) ON DELETE SET NULL,
  base_version_id UUID NOT NULL REFERENCES public.website_versions (id),
  current_version_id UUID NOT NULL REFERENCES public.website_versions (id),
  proposed_patches JSONB NOT NULL DEFAULT '[]'::jsonb,
  conflicting_fields JSONB NOT NULL DEFAULT '[]'::jsonb,
  status TEXT NOT NULL DEFAULT 'open'
    CHECK (
      status IN (
        'open',
        'resolved_keep_manual',
        'resolved_accept_ai',
        'resolved_mixed',
        'rejected'
      )
    ),
  resolutions JSONB NOT NULL DEFAULT '[]'::jsonb,
  result_version_id UUID REFERENCES public.website_versions (id) ON DELETE SET NULL,
  resolved_by UUID REFERENCES public.profiles (user_id),
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_website_sync_conflicts_open
  ON public.website_sync_conflicts (website_id, status, created_at DESC);

-- Loop-prevention tokens: recent platform→WP applies suppress Elementor save webhooks
CREATE TABLE IF NOT EXISTS public.website_sync_suppressions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  website_id UUID NOT NULL REFERENCES public.websites (id) ON DELETE CASCADE,
  client_id UUID NOT NULL REFERENCES public.clients (id) ON DELETE CASCADE,
  token TEXT NOT NULL UNIQUE,
  apply_job_id UUID REFERENCES public.wordpress_apply_jobs (id) ON DELETE SET NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_website_sync_suppressions_active
  ON public.website_sync_suppressions (website_id, expires_at);

ALTER TABLE public.website_sync_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.website_sync_conflicts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.website_sync_suppressions ENABLE ROW LEVEL SECURITY;

CREATE POLICY website_sync_events_select ON public.website_sync_events
  FOR SELECT TO authenticated
  USING (public.user_can_access_client(client_id));

CREATE POLICY website_sync_events_write ON public.website_sync_events
  FOR ALL TO authenticated
  USING (public.user_can_write_client(client_id))
  WITH CHECK (public.user_can_write_client(client_id));

CREATE POLICY website_sync_conflicts_select ON public.website_sync_conflicts
  FOR SELECT TO authenticated
  USING (public.user_can_access_client(client_id));

CREATE POLICY website_sync_conflicts_write ON public.website_sync_conflicts
  FOR ALL TO authenticated
  USING (public.user_can_write_client(client_id))
  WITH CHECK (public.user_can_write_client(client_id));

CREATE POLICY website_sync_suppressions_select ON public.website_sync_suppressions
  FOR SELECT TO authenticated
  USING (public.user_can_access_client(client_id));

CREATE POLICY website_sync_suppressions_write ON public.website_sync_suppressions
  FOR ALL TO authenticated
  USING (public.user_can_write_client(client_id))
  WITH CHECK (public.user_can_write_client(client_id));

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.website_sync_events TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.website_sync_conflicts TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.website_sync_suppressions TO service_role;
