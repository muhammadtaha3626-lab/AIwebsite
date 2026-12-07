-- Fix: n8n callbacks use the service role to claim replay keys.
-- Without these grants, claimReplayKey fails with:
--   "Failed to claim replay key." / permission denied for table webhook_replay_keys

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.webhook_replay_keys TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.workflow_idempotency_keys TO service_role;

-- workflow_runs / workflow_events are updated by the same callback path
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.workflow_runs TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.workflow_events TO service_role;
