-- Allow one active design concept per transcript file per AI provider
-- (Claude / ChatGPT / Gemini in parallel).

DROP INDEX IF EXISTS public.design_concepts_transcript_file_unique;

CREATE UNIQUE INDEX IF NOT EXISTS design_concepts_transcript_provider_unique
  ON public.design_concepts (drive_transcript_file_id, provider)
  WHERE drive_transcript_file_id IS NOT NULL
    AND provider IS NOT NULL
    AND status IN (
      'queued',
      'generating',
      'rendering',
      'ready',
      'awaiting_approval',
      'approved'
    );

COMMENT ON INDEX public.design_concepts_transcript_provider_unique IS
  'Parallel Design Review: one active concept per Drive transcript + provider (anthropic/openai/gemini).';
