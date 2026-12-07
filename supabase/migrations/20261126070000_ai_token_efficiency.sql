-- Token-efficient AI context: budgets, client-scoped context cache, transcript skip fingerprint

ALTER TABLE public.ai_generation_limits
  ADD COLUMN IF NOT EXISTS max_tokens_per_day INT NOT NULL DEFAULT 500000,
  ADD COLUMN IF NOT EXISTS max_estimated_cost_usd_per_day NUMERIC(12, 4) NOT NULL DEFAULT 50,
  ADD COLUMN IF NOT EXISTS max_trigger_attempts INT NOT NULL DEFAULT 3;

COMMENT ON COLUMN public.ai_generation_limits.max_tokens_per_day IS
  'Soft daily token budget per project/global. Enforced in Next.js before n8n trigger.';
COMMENT ON COLUMN public.ai_generation_limits.max_estimated_cost_usd_per_day IS
  'Soft estimated USD spend cap per day (from recorded cost_estimate). Not live billing.';
COMMENT ON COLUMN public.ai_generation_limits.max_trigger_attempts IS
  'Bounded retries for n8n AI triggers (validation / transient).';

-- Client-scoped AI context cache (never share across clients)
CREATE TABLE IF NOT EXISTS public.ai_context_cache (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NOT NULL REFERENCES public.clients (id) ON DELETE CASCADE,
  project_id UUID REFERENCES public.projects (id) ON DELETE CASCADE,
  cache_kind TEXT NOT NULL
    CHECK (
      cache_kind IN (
        'generation_context',
        'requirement_context',
        'revision_context',
        'transcript_excerpt'
      )
    ),
  content_hash TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  token_estimate INT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '7 days'),
  UNIQUE (client_id, cache_kind, content_hash)
);

CREATE INDEX IF NOT EXISTS idx_ai_context_cache_client_kind
  ON public.ai_context_cache (client_id, cache_kind, expires_at);

COMMENT ON TABLE public.ai_context_cache IS
  'Client-scoped AI context cache keyed by content hash. Never reuse across unrelated clients.';

-- Fingerprint last successful requirement analysis context per transcript
ALTER TABLE public.transcripts
  ADD COLUMN IF NOT EXISTS last_analyzed_context_hash TEXT,
  ADD COLUMN IF NOT EXISTS last_analyzed_at TIMESTAMPTZ;

ALTER TABLE public.ai_context_cache ENABLE ROW LEVEL SECURITY;

CREATE POLICY ai_context_cache_select ON public.ai_context_cache
  FOR SELECT TO authenticated
  USING (public.user_can_access_client(client_id));

CREATE POLICY ai_context_cache_write ON public.ai_context_cache
  FOR ALL TO authenticated
  USING (public.is_agency_staff() AND public.user_can_write_client(client_id))
  WITH CHECK (public.is_agency_staff() AND public.user_can_write_client(client_id));

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.ai_context_cache TO service_role;
GRANT SELECT, UPDATE ON TABLE public.transcripts TO service_role;
GRANT SELECT ON TABLE public.ai_generation_limits TO service_role;
