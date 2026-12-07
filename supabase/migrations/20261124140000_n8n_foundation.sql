-- Phase 5: n8n integration foundation — replay/idempotency tracking

CREATE TABLE public.webhook_replay_keys (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  scope TEXT NOT NULL,
  replay_key TEXT NOT NULL,
  correlation_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL,
  UNIQUE (scope, replay_key)
);

CREATE INDEX idx_webhook_replay_keys_expires ON public.webhook_replay_keys (expires_at);

CREATE TABLE public.workflow_idempotency_keys (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  idempotency_key TEXT NOT NULL UNIQUE,
  event_type TEXT NOT NULL,
  client_id UUID REFERENCES public.clients (id) ON DELETE SET NULL,
  workflow_run_id UUID REFERENCES public.workflow_runs (id) ON DELETE SET NULL,
  job_id UUID,
  response_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_workflow_idempotency_client ON public.workflow_idempotency_keys (client_id);

ALTER TABLE public.workflow_runs
  ADD COLUMN IF NOT EXISTS event_id UUID,
  ADD COLUMN IF NOT EXISTS event_type TEXT,
  ADD COLUMN IF NOT EXISTS correlation_id TEXT,
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT,
  ADD COLUMN IF NOT EXISTS schema_version TEXT,
  ADD COLUMN IF NOT EXISTS project_id UUID REFERENCES public.projects (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS job_id UUID,
  ADD COLUMN IF NOT EXISTS attempt_count INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS max_attempts INT NOT NULL DEFAULT 3,
  ADD COLUMN IF NOT EXISTS last_error JSONB,
  ADD COLUMN IF NOT EXISTS callback_status TEXT
    CHECK (callback_status IS NULL OR callback_status IN ('pending', 'received', 'failed'));

CREATE UNIQUE INDEX IF NOT EXISTS idx_workflow_runs_idempotency
  ON public.workflow_runs (idempotency_key)
  WHERE idempotency_key IS NOT NULL;

ALTER TABLE public.webhook_replay_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workflow_idempotency_keys ENABLE ROW LEVEL SECURITY;

CREATE POLICY webhook_replay_keys_agency ON public.webhook_replay_keys
  FOR ALL TO authenticated
  USING (public.is_agency_staff())
  WITH CHECK (public.is_agency_admin());

CREATE POLICY workflow_idempotency_keys_agency ON public.workflow_idempotency_keys
  FOR ALL TO authenticated
  USING (public.is_agency_staff())
  WITH CHECK (public.is_agency_staff());
