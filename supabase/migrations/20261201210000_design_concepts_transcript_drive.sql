-- Phase 1: AIWP 53 transcript → website design (Drive client folders + Wait resume).

ALTER TABLE public.design_concepts
  DROP CONSTRAINT IF EXISTS design_concepts_source_check;

ALTER TABLE public.design_concepts
  ADD CONSTRAINT design_concepts_source_check
  CHECK (source IN ('google_meet', 'google_meet_notes', 'client_drive_transcript'));

ALTER TABLE public.design_concepts
  DROP CONSTRAINT IF EXISTS design_concepts_status_check;

ALTER TABLE public.design_concepts
  ADD CONSTRAINT design_concepts_status_check
  CHECK (status IN (
    'queued',
    'generating',
    'rendering',
    'ready',
    'awaiting_approval',
    'approved',
    'rejected',
    'failed'
  ));

ALTER TABLE public.design_concepts
  ADD COLUMN IF NOT EXISTS client_email text,
  ADD COLUMN IF NOT EXISTS drive_client_folder_id text,
  ADD COLUMN IF NOT EXISTS drive_transcript_file_id text,
  ADD COLUMN IF NOT EXISTS drive_transcript_file_name text,
  ADD COLUMN IF NOT EXISTS drive_generation_folder_id text,
  ADD COLUMN IF NOT EXISTS drive_design_folder_id text,
  ADD COLUMN IF NOT EXISTS drive_png_file_id text,
  ADD COLUMN IF NOT EXISTS design_version_label text,
  ADD COLUMN IF NOT EXISTS n8n_execution_id text,
  ADD COLUMN IF NOT EXISTS n8n_resume_url text,
  ADD COLUMN IF NOT EXISTS approval_status text DEFAULT 'pending';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'design_concepts_approval_status_check'
  ) THEN
    ALTER TABLE public.design_concepts
      ADD CONSTRAINT design_concepts_approval_status_check
      CHECK (approval_status IN ('pending', 'approved', 'rejected'));
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS design_concepts_transcript_file_unique
  ON public.design_concepts (drive_transcript_file_id)
  WHERE drive_transcript_file_id IS NOT NULL
    AND status IN (
      'queued',
      'generating',
      'rendering',
      'ready',
      'awaiting_approval',
      'approved'
    );

CREATE INDEX IF NOT EXISTS design_concepts_client_email_idx
  ON public.design_concepts (client_email);

COMMENT ON COLUMN public.design_concepts.n8n_resume_url IS
  'n8n Wait resume URL for Phase 2 approval/rejection. Service-role only; never expose to clients.';

COMMENT ON COLUMN public.design_concepts.source IS
  'google_meet | google_meet_notes | client_drive_transcript (AIWP 52 → 53 Drive path)';
