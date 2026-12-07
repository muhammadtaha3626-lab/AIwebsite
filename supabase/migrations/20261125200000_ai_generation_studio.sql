-- Phase 10: Multi-provider AI Generation Studio

ALTER TABLE public.ai_provider_settings
  ADD COLUMN IF NOT EXISTS live_verified BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS integration_status TEXT NOT NULL DEFAULT 'not_configured'
    CHECK (integration_status IN ('not_configured', 'configured', 'error')),
  ADD COLUMN IF NOT EXISTS notes TEXT,
  ADD COLUMN IF NOT EXISTS sort_order INT NOT NULL DEFAULT 100;

COMMENT ON TABLE public.ai_provider_settings IS
  'Non-secret provider/model catalogue. API keys live only in n8n. Model IDs are configurable — do not assume latest.';

ALTER TABLE public.ai_generation_jobs
  ADD COLUMN IF NOT EXISTS website_id UUID REFERENCES public.websites (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS requirement_version_id UUID REFERENCES public.requirement_versions (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS base_website_version_id UUID REFERENCES public.website_versions (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS result_version_id UUID REFERENCES public.website_versions (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS generation_mode TEXT NOT NULL DEFAULT 'new_design'
    CHECK (
      generation_mode IN (
        'new_design',
        'revise_design',
        'page',
        'component'
      )
    ),
  ADD COLUMN IF NOT EXISTS instructions TEXT,
  ADD COLUMN IF NOT EXISTS target_page_id TEXT,
  ADD COLUMN IF NOT EXISTS target_component_id TEXT,
  ADD COLUMN IF NOT EXISTS validation_attempts INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS max_validation_attempts INT NOT NULL DEFAULT 2,
  ADD COLUMN IF NOT EXISTS cost_estimate JSONB,
  ADD COLUMN IF NOT EXISTS workflow_run_id UUID REFERENCES public.workflow_runs (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

DROP TRIGGER IF EXISTS trg_ai_generation_jobs_updated_at ON public.ai_generation_jobs;
CREATE TRIGGER trg_ai_generation_jobs_updated_at
  BEFORE UPDATE ON public.ai_generation_jobs
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_ai_generation_jobs_project_created
  ON public.ai_generation_jobs (project_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_ai_generation_jobs_status
  ON public.ai_generation_jobs (status);

-- Configurable generation limits (per project optional override; global defaults via null project_id)
CREATE TABLE IF NOT EXISTS public.ai_generation_limits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID REFERENCES public.clients (id) ON DELETE CASCADE,
  project_id UUID REFERENCES public.projects (id) ON DELETE CASCADE,
  max_jobs_per_day INT NOT NULL DEFAULT 50,
  max_tokens_per_job INT NOT NULL DEFAULT 120000,
  max_validation_attempts INT NOT NULL DEFAULT 2,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (project_id)
);

ALTER TABLE public.ai_generation_limits ENABLE ROW LEVEL SECURITY;

CREATE POLICY ai_generation_limits_agency ON public.ai_generation_limits
  FOR ALL TO authenticated
  USING (
    client_id IS NULL
    OR public.user_can_access_client(client_id)
  )
  WITH CHECK (
    client_id IS NULL
    OR public.user_can_write_client(client_id)
  );

-- Seed configurable model catalogue (disabled / not_configured until live-verified).
-- Model IDs are examples only — operators configure actual IDs; never hardcode "latest".
INSERT INTO public.ai_provider_settings (provider, model, display_name, enabled, live_verified, integration_status, sort_order, notes)
VALUES
  ('openai', 'gpt-4.1', 'OpenAI GPT-4.1 (configure ID)', false, false, 'not_configured', 10, 'Replace model ID with your enabled OpenAI model. Credentials only in n8n.'),
  ('openai', 'gpt-4.1-mini', 'OpenAI GPT-4.1 mini (configure ID)', false, false, 'not_configured', 20, 'Configurable model ID — verify availability in your OpenAI account.'),
  ('gemini', 'gemini-2.0-flash', 'Gemini 2.0 Flash (configure ID)', false, false, 'not_configured', 30, 'Configurable model ID — verify in Google AI Studio / Vertex.'),
  ('gemini', 'gemini-1.5-pro', 'Gemini 1.5 Pro (configure ID)', false, false, 'not_configured', 40, 'Configurable model ID.'),
  ('anthropic', 'claude-sonnet-4-5', 'Claude Sonnet (configure ID)', false, false, 'not_configured', 50, 'Configurable model ID — verify in Anthropic console.'),
  ('anthropic', 'claude-haiku-4-5', 'Claude Haiku (configure ID)', false, false, 'not_configured', 60, 'Configurable model ID.')
ON CONFLICT (provider, model) DO NOTHING;

-- Global default limits row
INSERT INTO public.ai_generation_limits (client_id, project_id, max_jobs_per_day, max_tokens_per_job, max_validation_attempts)
SELECT NULL, NULL, 50, 120000, 2
WHERE NOT EXISTS (
  SELECT 1 FROM public.ai_generation_limits WHERE project_id IS NULL AND client_id IS NULL
);

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.ai_generation_jobs TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.website_versions TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.websites TO service_role;
GRANT SELECT ON TABLE public.ai_provider_settings TO service_role;
GRANT SELECT ON TABLE public.ai_generation_limits TO service_role;
