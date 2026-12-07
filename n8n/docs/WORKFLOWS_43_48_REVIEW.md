# Review: workflows 43–48 (Phase 16 artefacts)

**Scope:** Only `43`–`48` (latest workflows that created JSON). Phase 17 created none.  
**Local n8n:** Not available (Docker CLI not present). **No runtime execution claimed.**

## Checklist results

| Check | Result |
|-------|--------|
| Valid JSON | Pass (`npm run n8n:validate`) |
| Node types (webhook, code, respondToWebhook, httpRequest, scheduleTrigger, stickyNote) | Compatible with n8n **1.72.x** |
| typeVersions | webhook `2`, code `2`, respondToWebhook `1.1`, httpRequest `4.2`, scheduleTrigger `1.2`, stickyNote `1` |
| Connections | Pass (incl. Schedule → Guard → Enqueue; Webhook → HMAC → Validate) |
| Expressions | `$env.*`, `$json.*`, `$execution.id`, `$workflow.name` only |
| I/O contract | Envelope `1.0.0` in; signed callback out; UUID + idempotency_key required on webhook |
| Credential placeholders | Env only (`AIWP_HMAC_SECRET`, `AIWP_CALLBACK_BASE_URL`, enqueue URLs) — no embedded secrets |
| Error handling | Failures throw in Validate/HMAC/Schedule Guard; bind **Error Workflow** to `00-error-handler` after import (IDs are instance-specific) |
| Retry limits | Callback + enqueue HTTP: `retryOnFail` max **3**, 2s between |
| Client ID validation | UUID when present |
| Idempotency | `idempotency_key` required (min 8) on webhook envelopes |
| Secure webhook auth | **Inbound HMAC** verified (`x-aiwp-signature` / `x-aiwp-timestamp`, 5m skew) |
| Hardcoded secrets | None |
| Unnecessary AI | None (no AI nodes) |
| Invented success | **Removed** for 43–46 unless `AIWP_BACKUP_LIVE=true`; 48 reports `not_configured`; 47 ack-only |

## Subworkflow dependencies

| Workflow | Depends on |
|----------|------------|
| `43`–`48` | Shared env HMAC/callback; **no Execute Workflow** edges |
| All | After import: Error Workflow → `00-error-handler` |
| `43`, `44` Schedule | `AIWP_BACKUP_ENQUEUE_URL` → Next.js enqueue (else schedule fails honestly) |
| `48` Schedule | `AIWP_HEALTH_ENQUEUE_URL` or `AIWP_SCHEDULE_ENQUEUE_URL` |
| Callbacks | Next.js `/api/webhooks/n8n/callback` |

No hard dependency on `45` from `43`/`44` inside n8n (integrity is a separate Next.js-triggered webhook).

## Import order

1. `00-error-handler.json`  
2. `47-workflow-failure-notification.json` (alerts; optional early)  
3. `43-scheduled-website-backup.json`  
4. `44-database-backup.json`  
5. `45-backup-integrity-verification.json`  
6. `46-backup-recovery.json`  
7. `48-integration-health-monitor.json`  

Then: set env vars → bind Error Workflow on each to `00` → keep **inactive** until enqueue URLs and `AIWP_BACKUP_LIVE` are intentionally set.

## Manual verification (when n8n is up)

1. Import in order above; confirm `active: false`.  
2. Set `AIWP_HMAC_SECRET`, `AIWP_CALLBACK_BASE_URL`.  
3. Trigger `43` webhook with unsigned body → expect HMAC rejection.  
4. Trigger with Next.js-signed envelope (valid UUIDs + idempotency_key) → accept + callback; expect `status: failed` / `not_configured` unless `AIWP_BACKUP_LIVE=true`.  
5. Enable Schedule on `43` without enqueue URL → expect Schedule Guard error (no invented backup).  
6. Confirm no AI credential prompts on these workflows.  
7. Do **not** record live backup/recovery success until a disposable restore proves it.

## Fixes applied in this review

- Inbound HMAC verification on all six webhooks  
- Schedule triggers connected (Guard + optional enqueue); no silent orphan schedules  
- UUID / idempotency_key validation  
- HTTP retries capped at 3  
- Removed empty `errorWorkflow: ""`; notes to bind `00` after import  
- Stopped inventing backup/integrity/recovery success without `AIWP_BACKUP_LIVE`  
- Left `00`–`42` untouched  
