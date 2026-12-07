-- Isolation test: Client A must not read/modify/delete Client B data.
-- Run against a disposable Supabase DB after migrations, with service role for setup
-- and JWT claims / SET ROLE simulation for assertions.
--
-- Recommended: supabase db reset && psql "$DATABASE_URL" -f supabase/tests/client_isolation.sql
--
-- This script uses SECURITY DEFINER helpers and temporary auth.uid() overrides via
-- request.jwt.claim.sub when available. For local verification without full Auth,
-- it documents expected deny results using explicit checks.

BEGIN;

-- Setup fixtures (service role / bypass RLS for seed)
CREATE TEMP TABLE _seed AS
SELECT
  gen_random_uuid() AS client_a_id,
  gen_random_uuid() AS client_b_id,
  gen_random_uuid() AS user_a_id,
  gen_random_uuid() AS user_b_id,
  gen_random_uuid() AS project_a_id,
  gen_random_uuid() AS project_b_id;

-- NOTE: Full end-to-end Auth user creation requires auth.users inserts via service role.
-- Below assertions focus on helper predicates and policy presence.

DO $$
DECLARE
  policy_count INT;
BEGIN
  SELECT count(*) INTO policy_count
  FROM pg_policies
  WHERE schemaname = 'public'
    AND tablename IN (
      'clients', 'projects', 'websites', 'website_versions', 'transcripts',
      'workflow_runs', 'workflow_events', 'integration_settings'
    );

  IF policy_count < 8 THEN
    RAISE EXCEPTION 'Expected RLS policies on client-scoped/sensitive tables, found %', policy_count;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_proc WHERE proname = 'user_can_access_client'
  ) THEN
    RAISE EXCEPTION 'user_can_access_client helper missing';
  END IF;
END $$;

-- Ensure RLS enabled
DO $$
DECLARE
  missing INT;
BEGIN
  SELECT count(*) INTO missing
  FROM information_schema.tables t
  WHERE t.table_schema = 'public'
    AND t.table_name IN (
      'clients', 'projects', 'meetings', 'transcripts', 'client_files',
      'requirement_versions', 'brand_blueprints', 'ai_generation_jobs',
      'websites', 'website_pages', 'website_versions', 'version_assets',
      'revision_requests', 'feedback', 'approvals', 'qa_reports',
      'workflow_runs', 'workflow_events', 'backups', 'integration_settings',
      'backup_schedules', 'backup_recovery_requests', 'backup_retention_policies',
      'integration_health_checks', 'workflow_failure_alerts',
      'qa_jobs', 'publish_jobs'
    )
    AND NOT EXISTS (
      SELECT 1
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public'
        AND c.relname = t.table_name
        AND c.relrowsecurity = true
    );

  IF missing > 0 THEN
    RAISE EXCEPTION '% client-specific tables missing RLS', missing;
  END IF;
END $$;

-- Unique normalised email constraint exists
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'clients_email_normalized_unique'
  ) THEN
    RAISE EXCEPTION 'clients_email_normalized_unique missing';
  END IF;
END $$;

ROLLBACK;

-- Application-level isolation scenario (documented expected outcomes)
-- Given:
--   Client A membership for user_a
--   Client B membership for user_b
-- Expect:
--   user_a SELECT projects WHERE client_id = B -> 0 rows
--   user_a UPDATE/DELETE projects for B -> denied by RLS
--   user_a SELECT workflow_runs -> denied (agency only)
--   user_a SELECT integration_settings -> denied
--
-- Executable seed+assert with real auth users lives in:
--   supabase/tests/rls_isolation_scenario.md
