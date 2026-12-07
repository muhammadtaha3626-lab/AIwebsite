-- Allow Meet notes (Drive "Google Meet" folder) as design-concept source.

ALTER TABLE public.design_concepts
  DROP CONSTRAINT IF EXISTS design_concepts_source_check;

ALTER TABLE public.design_concepts
  ADD CONSTRAINT design_concepts_source_check
  CHECK (source IN ('google_meet', 'google_meet_notes'));

COMMENT ON COLUMN public.design_concepts.source IS
  'google_meet = legacy transcript path; google_meet_notes = Drive Meet notes (ADR-044).';
