-- Design concept versions (Meet → Claude prototype → PNG previews → Yes/No).
-- Approving locks the concept; it does not publish a website.

CREATE TABLE IF NOT EXISTS public.design_concepts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NOT NULL REFERENCES public.clients(id),
  project_id UUID REFERENCES public.projects(id),
  meeting_id UUID REFERENCES public.meetings(id),
  transcript_id UUID REFERENCES public.transcripts(id),
  version_number INTEGER NOT NULL DEFAULT 1,
  parent_concept_id UUID REFERENCES public.design_concepts(id),
  source TEXT NOT NULL DEFAULT 'google_meet'
    CHECK (source IN ('google_meet')),
  status TEXT NOT NULL DEFAULT 'queued'
    CHECK (status IN (
      'queued',
      'generating',
      'rendering',
      'ready',
      'approved',
      'rejected',
      'failed'
    )),
  title TEXT,
  summary TEXT,
  design_spec JSONB NOT NULL DEFAULT '{}'::jsonb,
  prototype_html TEXT,
  desktop_preview_data_url TEXT,
  mobile_preview_data_url TEXT,
  render_mode TEXT NOT NULL DEFAULT 'stub'
    CHECK (render_mode IN ('live', 'stub', 'failed')),
  content_hash TEXT,
  provider TEXT NOT NULL DEFAULT 'anthropic',
  model TEXT,
  prompt_version TEXT NOT NULL DEFAULT 'design-concept-v1',
  live_ai BOOLEAN NOT NULL DEFAULT false,
  error_message TEXT,
  decision_feedback TEXT,
  decided_by UUID REFERENCES auth.users(id),
  decided_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT design_concepts_meeting_version_unique
    UNIQUE (meeting_id, version_number)
);

CREATE INDEX IF NOT EXISTS design_concepts_client_idx
  ON public.design_concepts (client_id, created_at DESC);
CREATE INDEX IF NOT EXISTS design_concepts_status_idx
  ON public.design_concepts (status);
CREATE INDEX IF NOT EXISTS design_concepts_transcript_idx
  ON public.design_concepts (transcript_id);

ALTER TABLE public.design_concepts ENABLE ROW LEVEL SECURITY;

CREATE POLICY design_concepts_select ON public.design_concepts
  FOR SELECT TO authenticated
  USING (public.user_can_access_client(client_id));

CREATE POLICY design_concepts_write ON public.design_concepts
  FOR ALL TO authenticated
  USING (
    public.is_agency_admin()
    OR public.user_can_write_client(client_id)
    OR public.user_can_access_client(client_id)
  )
  WITH CHECK (
    public.is_agency_admin()
    OR public.user_can_write_client(client_id)
    OR public.user_can_access_client(client_id)
  );

GRANT SELECT, INSERT, UPDATE ON TABLE public.design_concepts TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.design_concepts TO service_role;

COMMENT ON TABLE public.design_concepts IS
  'Visual design concepts from Meet transcripts; Yes/No approval before production code gen.';
