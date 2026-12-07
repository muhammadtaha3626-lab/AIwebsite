# Database Schema

**Project:** AI-Powered Website Production Platform  
**Store:** Supabase PostgreSQL + Auth  
**Status:** Phase 4–5 migrations implemented under `supabase/migrations/`

## Roles

| Role | Meaning |
|------|---------|
| `agency_admin` | Agency administrator — full agency access |
| `agency_staff` | Agency staff — access via `staff_client_access` grants |
| `client` | Client user — access via `client_memberships` only |

Authorisation uses `public.profiles.role` and membership/grant tables. **Never** trust `auth.users.raw_user_meta_data` for authorisation.

## Core identity

### `clients`
- `id` UUID PK (permanent; never changes with email)
- `email` CITEXT + generated `email_normalized` UNIQUE
- `google_drive_folder_id`, status, timestamps

### `profiles`
- `user_id` PK → `auth.users`
- `role` ∈ agency_admin | agency_staff | client
- `is_active`

### `client_memberships`
- Links client users to exactly their client (`client_id`, `user_id` unique)

### `staff_client_access`
- Explicit per-client grants for `agency_staff`

### `client_email_history`
- Append-only history on email change (trigger); UUID unchanged

### `invitations`
- Staff-initiated invites; `token_hash`; client role requires `client_id` (optional path; public signup no longer requires a token)

### `signup_requests`
- Client self-signup pending agency verification; `status` ∈ `pending|approved|rejected`; links optional `auth_user_id` / `client_id`

### `agency_notifications`
- In-app alerts for agency admin/staff (e.g. new signup requests)

## Domain tables

`projects`, `meetings`, `transcripts`, `client_files`, `requirement_versions`, `brand_blueprints`, `ai_provider_settings`, `ai_generation_jobs`, `websites`, `website_pages`, `website_versions`, `version_assets`, `revision_requests`, `feedback`, `approvals`, `workflow_runs`, `workflow_events`, `webhook_replay_keys`, `workflow_idempotency_keys`, `qa_reports`, `backups`, `integration_settings`, `audit_logs`

All client-owned rows carry `client_id` FK to `clients(id)` (nullable only where review/global agency scope requires it, e.g. unresolved transcripts / global backups).

### n8n tracking (Phase 5)

- `workflow_runs` extended with `event_id`, `event_type`, `correlation_id`, `idempotency_key`, `schema_version`, `project_id`, `job_id`, `attempt_count`, `max_attempts`, `last_error`, `callback_status`
- `webhook_replay_keys` — replay protection for signed callbacks
- `workflow_idempotency_keys` — trigger idempotency + response snapshots

### Client management (Phase 6)

- `clients.provisioning_status` ∈ `not_started|queued|provisioning|ready|failed|not_configured`
- Agency staff may `INSERT` clients; write updates still require admin or `staff_client_access`
- Email uniqueness via `email_normalized`; history via `client_email_history` trigger

### Google Drive (Phase 7)

- `client_drive_folders` — one row per client; `parent_folder_id` + `folders` JSONB (keyed by stable `folder_key`)
- `drive_provision_locks` — concurrent ensure protection
- `drive_download_grants` — hashed short-lived download tokens
- `client_files` extended: `folder_key`, `project_folder_id`, `version_ref`, `upload_status`, `metadata`
- Trigger syncs `clients.google_drive_folder_id` from parent folder ID

### Transcripts (Phase 8)

- `meetings` extended: nullable `client_id`, `external_meeting_id`, `meeting_at`, `participants`, `transcript_status`, `processing_status`
- `transcripts` extended: file meta, extracted text refs, processing/duplicate/match fields; unique `content_hash`
- `manual_review_queue` for ambiguous assignment
- Provider rows in `integration_settings` seeded `not_configured` (manual marked configured)

### Token-efficient AI context

- `ai_generation_limits` — `max_jobs_per_day`, `max_tokens_per_job`, `max_tokens_per_day`, `max_estimated_cost_usd_per_day`, `max_validation_attempts`, `max_trigger_attempts`
- `ai_context_cache` — client-scoped (`client_id` + `cache_kind` + `content_hash`); never reused across unrelated clients
- `transcripts.last_analyzed_context_hash` / `last_analyzed_at` — skip re-analysis when context fingerprint unchanged
- Migration: `20261126070000_ai_token_efficiency.sql`

## RLS summary

- Enabled on every client-specific and sensitive table
- `user_can_access_client(id)` / `user_can_write_client(id)` helpers
- **Clients cannot** read `workflow_runs`, `workflow_events`, or `integration_settings`
- Agency admin manages integrations; staff may read integration status metadata (no secrets stored)
- `webhook_replay_keys` / `workflow_idempotency_keys` agency-only (service role used by webhook handlers)

## Migrations

| File | Purpose |
|------|---------|
| `20261124120000_extensions.sql` | pgcrypto, citext |
| `20261124120100_identity.sql` | clients, profiles, memberships, invitations |
| `20261124120200_domain_tables.sql` | domain entities |
| `20261124120300_rls_helpers.sql` | authz helpers |
| `20261124120400_rls_policies.sql` | RLS policies |
| `20261124140000_n8n_foundation.sql` | replay/idempotency + workflow_runs envelope columns |
| `20261124150000_client_management.sql` | provisioning_status + clients insert RLS |
| `20261124160000_google_drive.sql` | Drive folder map, locks, download grants, file columns |
| `20261124170000_transcript_management.sql` | meetings/transcripts extensions, manual_review_queue, provider seeds |

## Isolation tests

- `supabase/tests/client_isolation.sql`
- `supabase/tests/rls_isolation_scenario.md`

## TypeScript types

`src/types/database.ts` — regenerate with `npm run db:types` when linked to a live Supabase project.
