-- Meeting provider enablement: store Zoom/Meet join links + fetch state.
-- Create/fetch stay not_configured until live-verified (see docs/phases/MEETING_PROVIDER_ENABLEMENT.md).

ALTER TABLE public.meetings
  ADD COLUMN IF NOT EXISTS join_url TEXT,
  ADD COLUMN IF NOT EXISTS start_url TEXT,
  ADD COLUMN IF NOT EXISTS host_email TEXT,
  ADD COLUMN IF NOT EXISTS link_status TEXT NOT NULL DEFAULT 'none'
    CHECK (link_status IN (
      'none',
      'pending',
      'ready',
      'failed',
      'not_configured'
    )),
  ADD COLUMN IF NOT EXISTS auto_fetch_status TEXT NOT NULL DEFAULT 'idle'
    CHECK (auto_fetch_status IN (
      'idle',
      'pending',
      'succeeded',
      'failed',
      'not_configured',
      'unavailable'
    )),
  ADD COLUMN IF NOT EXISTS provider_meta JSONB NOT NULL DEFAULT '{}'::jsonb;

COMMENT ON COLUMN public.meetings.join_url IS 'Participant join URL from Zoom/Meet create workflow';
COMMENT ON COLUMN public.meetings.start_url IS 'Host start URL when provided by Zoom';
COMMENT ON COLUMN public.meetings.link_status IS 'Provider link creation state; not_configured until live create verified';
COMMENT ON COLUMN public.meetings.auto_fetch_status IS 'Transcript auto-fetch state; not_configured until V-001/V-002 live';

GRANT SELECT, INSERT, UPDATE ON TABLE public.meetings TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.meetings TO service_role;
