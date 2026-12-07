-- Phase 8: meeting transcript management — extended meetings, transcripts, review queue

-- Allow unassigned provider meetings (ambiguous client identity)
ALTER TABLE public.meetings
  ALTER COLUMN client_id DROP NOT NULL;

ALTER TABLE public.meetings
  ADD COLUMN IF NOT EXISTS external_meeting_id TEXT,
  ADD COLUMN IF NOT EXISTS meeting_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS participants JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS transcript_status TEXT NOT NULL DEFAULT 'none'
    CHECK (
      transcript_status IN (
        'none',
        'pending',
        'available',
        'missing',
        'failed'
      )
    ),
  ADD COLUMN IF NOT EXISTS processing_status TEXT NOT NULL DEFAULT 'not_started'
    CHECK (
      processing_status IN (
        'not_started',
        'queued',
        'processing',
        'normalised',
        'failed',
        'needs_assignment'
      )
    );

-- Prefer meeting_at; keep scheduled_at for legacy
UPDATE public.meetings
SET meeting_at = COALESCE(meeting_at, scheduled_at)
WHERE meeting_at IS NULL AND scheduled_at IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_meetings_provider_external
  ON public.meetings (source, external_meeting_id)
  WHERE external_meeting_id IS NOT NULL;

-- Full unique constraint for upsert ON CONFLICT (source, external_meeting_id)
-- PostgreSQL treats NULL external ids as distinct.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'meetings_source_external_uid'
  ) THEN
    ALTER TABLE public.meetings
      ADD CONSTRAINT meetings_source_external_uid
      UNIQUE (source, external_meeting_id);
  END IF;
EXCEPTION
  WHEN unique_violation THEN
    NULL; -- existing duplicates with nulls are fine; partial index remains
END $$;

CREATE INDEX IF NOT EXISTS idx_meetings_processing
  ON public.meetings (processing_status);

CREATE INDEX IF NOT EXISTS idx_meetings_unassigned
  ON public.meetings (client_id)
  WHERE client_id IS NULL;

ALTER TABLE public.transcripts
  ADD COLUMN IF NOT EXISTS file_name TEXT,
  ADD COLUMN IF NOT EXISTS mime_type TEXT,
  ADD COLUMN IF NOT EXISTS size_bytes BIGINT,
  ADD COLUMN IF NOT EXISTS format TEXT,
  ADD COLUMN IF NOT EXISTS extracted_text_path TEXT,
  ADD COLUMN IF NOT EXISTS extracted_text_preview TEXT,
  ADD COLUMN IF NOT EXISTS client_file_id UUID REFERENCES public.client_files (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS processing_status TEXT NOT NULL DEFAULT 'not_started'
    CHECK (
      processing_status IN (
        'not_started',
        'queued',
        'uploading',
        'normalising',
        'ready',
        'failed',
        'duplicate'
      )
    ),
  ADD COLUMN IF NOT EXISTS duplicate_of_transcript_id UUID REFERENCES public.transcripts (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS participants JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS match_confidence TEXT
    CHECK (
      match_confidence IS NULL
      OR match_confidence IN ('exact', 'ambiguous', 'unmatched', 'manual')
    ),
  ADD COLUMN IF NOT EXISTS match_rationale JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS original_preserved BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

-- Duplicate detection: unique content hash per source when hash present
CREATE UNIQUE INDEX IF NOT EXISTS idx_transcripts_content_hash_unique
  ON public.transcripts (content_hash)
  WHERE content_hash IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_transcripts_status ON public.transcripts (status);
CREATE INDEX IF NOT EXISTS idx_transcripts_processing ON public.transcripts (processing_status);
CREATE INDEX IF NOT EXISTS idx_transcripts_external
  ON public.transcripts (source, external_ref)
  WHERE external_ref IS NOT NULL;

CREATE TRIGGER trg_transcripts_updated_at
  BEFORE UPDATE ON public.transcripts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Explicit manual assignment queue (ambiguous / unassigned transcripts & meetings)
CREATE TABLE public.manual_review_queue (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kind TEXT NOT NULL
    CHECK (kind IN ('transcript_assignment', 'meeting_assignment', 'conflict')),
  status TEXT NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'resolved', 'dismissed')),
  client_id UUID REFERENCES public.clients (id) ON DELETE SET NULL,
  project_id UUID REFERENCES public.projects (id) ON DELETE SET NULL,
  meeting_id UUID REFERENCES public.meetings (id) ON DELETE SET NULL,
  transcript_id UUID REFERENCES public.transcripts (id) ON DELETE SET NULL,
  provider TEXT
    CHECK (
      provider IS NULL
      OR provider IN ('google_meet', 'zoom', 'teams', 'manual')
    ),
  title TEXT,
  reason TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  resolved_by UUID REFERENCES public.profiles (user_id),
  resolved_at TIMESTAMPTZ,
  resolution_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_manual_review_queue_status ON public.manual_review_queue (status);
CREATE INDEX idx_manual_review_queue_kind ON public.manual_review_queue (kind);

CREATE TRIGGER trg_manual_review_queue_updated_at
  BEFORE UPDATE ON public.manual_review_queue
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.manual_review_queue ENABLE ROW LEVEL SECURITY;

CREATE POLICY manual_review_queue_agency ON public.manual_review_queue
  FOR ALL TO authenticated
  USING (public.is_agency_staff())
  WITH CHECK (public.is_agency_staff());

-- Agency may insert/update unassigned transcripts (null client_id) for review intake
CREATE POLICY transcripts_agency_insert_unassigned ON public.transcripts
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_agency_staff()
    AND (
      client_id IS NULL
      OR public.user_can_write_client(client_id)
    )
  );

CREATE POLICY transcripts_agency_update_review ON public.transcripts
  FOR UPDATE TO authenticated
  USING (public.is_agency_staff())
  WITH CHECK (
    public.is_agency_staff()
    AND (
      client_id IS NULL
      OR public.user_can_write_client(client_id)
    )
  );

-- Agency may create/select unassigned meetings
CREATE POLICY meetings_agency_insert_unassigned ON public.meetings
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_agency_staff()
    AND (
      client_id IS NULL
      OR public.user_can_write_client(client_id)
    )
  );

CREATE POLICY meetings_agency_select_unassigned ON public.meetings
  FOR SELECT TO authenticated
  USING (public.is_agency_staff());

CREATE POLICY meetings_agency_update_unassigned ON public.meetings
  FOR UPDATE TO authenticated
  USING (public.is_agency_staff())
  WITH CHECK (
    public.is_agency_staff()
    AND (
      client_id IS NULL
      OR public.user_can_write_client(client_id)
    )
  );

-- Seed provider integration rows as not_configured (never claim live until verified)
INSERT INTO public.integration_settings (integration_key, display_name, status, config)
VALUES
  (
    'google_meet_transcripts',
    'Google Meet transcripts',
    'not_configured',
    '{"provider":"google_meet","workflow":"09-google-meet-transcript","requires_consent":true}'::jsonb
  ),
  (
    'zoom_transcripts',
    'Zoom transcripts',
    'not_configured',
    '{"provider":"zoom","workflow":"10-zoom-transcript","requires_consent":true}'::jsonb
  ),
  (
    'teams_transcripts',
    'Microsoft Teams transcripts',
    'not_configured',
    '{"provider":"teams","workflow":"11-teams-transcript","requires_consent":true}'::jsonb
  ),
  (
    'manual_transcripts',
    'Manual transcript upload',
    'configured',
    '{"provider":"manual","workflow":"08-manual-transcript-intake","always_available":true}'::jsonb
  )
ON CONFLICT (integration_key) DO NOTHING;
