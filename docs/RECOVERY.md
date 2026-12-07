# Backups, recovery, and objectives

**Status:** Procedures documented. Recovery is **not** claimed verified until an actual restore test succeeds in a disposable environment.

## Scope

Backups coordinated by n8n cover:

| Type | Source | Notes |
|------|--------|--------|
| Website JSON | Immutable `website_versions` / content snapshot | Primary platform representation |
| Elementor snapshots | WP plugin / version `elementor_data` | Free-safe registry only |
| WordPress database | Hosting-supported DB dump | Mechanism depends on host |
| WordPress files | Theme/plugins/uploads subset | Relevant files only |
| Media assets | Drive + WP media | Manifest + checksums |
| Supabase database | Plan-supported export/backup API | Mechanism depends on selected Supabase plan |
| Manifests + SHA-256 | Always | Integrity verification workflow `45` |

Independent S3-compatible storage is used **when configured**. Until then storage status is `not_configured` and Drive `backups` folder is used as a partial store.

**Google Drive version history alone is not a complete disaster recovery solution.**

## Retention

Proposed (ADR-014): 30 daily + 12 monthly.

**Automatic deletion must not run** until a `backup_retention_policies` row is explicitly `approved = true` by an agency admin. The application refuses delete attempts while unapproved.

## Schedules

Configurable via agency `/backups` UI → `backup_schedules` (cron + timezone + backup types). n8n workflows:

- `43-scheduled-website-backup.json` — default cron `0 2 * * *` (inactive until activated)
- `44-database-backup.json` — default weekly `0 3 * * 0`
- `48-integration-health-monitor.json` — every 6 hours

## Recovery objectives (targets)

These are **planning targets**, not measured SLOs, until a disposable restore drill succeeds and numbers are recorded below.

| Objective | Target (proposed) | Measured |
|-----------|-------------------|----------|
| **RPO** (recovery point) | ≤ 24 hours for scheduled website + DB backups; ≤ 1 hour for pre-publish backups | _Not measured — restore unverified_ |
| **RTO** (recovery time) | ≤ 4 hours to restore a single website to disposable/staging from last good backup | _Not measured — restore unverified_ |

Update the Measured column only after a successful disposable restore with timestamps logged in `backup_recovery_requests` (`restore_verified = true`).

## Disposable restore drill (required before claiming verification)

1. Provision a **disposable** WordPress + empty Supabase project (or isolated schema) — never production.
2. Select a `succeeded` backup in `/backups` → **Recover (disposable)**.
3. n8n runs `46-backup-recovery`; Next.js keeps `restore_verified = false` until the drill proves success.
4. Restore website JSON / Elementor / DB / files per backup manifest into the disposable environment.
5. Verify: site loads, content hash matches where applicable, checksums pass (`45-backup-integrity-verification`).
6. Only then mark `restore_verified = true` via a successful callback that explicitly sets that flag after human confirmation of the drill.
7. Record wall-clock RTO and oldest recoverable point (RPO) in this document’s Measured column and in the recovery request `result` JSON.

Until step 6 completes, UI and docs must say recovery is **unverified**.

## Failure alerts and monitoring

- Agency `/automations` shows workflow name, client, project, status, start/completion, duration, retry count, sanitised error, correlation ID.
- Bounded retries: `attempt_count < max_attempts`.
- Failure alerts via `47-workflow-failure-notification` + `workflow_failure_alerts` (sanitised messages only).
- **Never expose sensitive workflow execution payloads** in UI or alerts.

## Related workflows

`43`–`48` in `n8n/workflows/`. See `docs/N8N_WORKFLOWS.md`.
