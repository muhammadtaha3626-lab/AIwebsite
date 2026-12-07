# n8n Integration Guide (Phase 5)

**Target n8n version:** `1.72.x` (compose pin: `n8nio/n8n:1.72.1`)  
**Runtime validation on Phase 5 host:** pending (no local n8n instance available)

## 1. Import workflows

1. Open n8n UI → **Workflows** → **Import from File**.
2. Import in order:
   - `n8n/workflows/00-error-handler.json`
   - `n8n/workflows/01-workflow-dispatcher.json`
   - `n8n/workflows/02-health-check.json`
   - `n8n/workflows/03-client-registration.json`
   - `n8n/workflows/04-google-drive-provisioning.json`
   - `n8n/workflows/05-google-drive-file-upload.json`
   - `n8n/workflows/06-google-drive-file-management.json`
   - `n8n/workflows/07-google-drive-reconciliation.json`
3. Confirm each workflow remains **Inactive**.

## 2. Configure credentials / env

Do **not** paste production secrets into workflow JSON.

| Binding | Where | Purpose |
|---------|--------|---------|
| `N8N_WEBHOOK_HMAC_SECRET` | Next.js server env | HMAC for outbound triggers + inbound callbacks |
| `N8N_BASE_URL` | Next.js server env | e.g. `http://localhost:5678` |
| `AIWP_CALLBACK_BASE_URL` | n8n env | e.g. `http://host.docker.internal:3000` |
| HMAC signature header | n8n Code/HTTP node | `x-aiwp-signature = hex(HMAC_SHA256(secret, timestamp + '.' + rawBody))` |

Credential manager: store provider AI keys only in n8n credentials (later workflows). Foundation workflows use HTTP + env placeholders only.

## 3. Activate workflows

1. Open each imported workflow.
2. Set Error Workflow on business workflows to **AIWP 00 Error Handler**.
3. Activate **02 Health Check** first for smoke testing.
4. Activate **01 Workflow Dispatcher** after callback URL + HMAC signing are wired.
5. Activate **00 Error Handler** and reference it from workflow settings.

## 4. Test workflows

### Health check

```bash
curl -X POST "$N8N_BASE_URL/webhook/aiwp/health-check" \
  -H "content-type: application/json" \
  -d "{\"event_id\":\"00000000-0000-4000-8000-000000000001\",\"event_type\":\"health.check\",\"schema_version\":\"1.0.0\",\"client_id\":null,\"project_id\":null,\"job_id\":null,\"correlation_id\":\"corr-1\",\"idempotency_key\":\"idem-health-1\",\"timestamp\":\"2026-11-24T15:00:00.000Z\",\"payload\":{\"ping\":true}}"
```

### Next.js async trigger (agency session required)

`POST /api/workflows/trigger` with body:

```json
{
  "eventType": "health.check",
  "idempotencyKey": "idem-unique-key",
  "workflowPath": "aiwp/health-check",
  "payload": { "ping": true }
}
```

Returns **202** with `workflowRunId` / `correlationId` immediately — does not wait for long-running AI work.

### Callback

n8n posts to `POST /api/webhooks/n8n/callback` with headers:

- `x-aiwp-timestamp`
- `x-aiwp-signature`
- `x-aiwp-correlation-id`

## 5. Connect Next.js callbacks

1. Set Next.js `N8N_BASE_URL` + `N8N_WEBHOOK_HMAC_SECRET`.
2. Set n8n `AIWP_CALLBACK_BASE_URL` to the Next.js origin.
3. Implement signature generation in n8n (Code node) before HTTP callback — replace `AIWP_HMAC_SIGNATURE_PLACEHOLDER`.
4. Persist status via existing `workflow_runs` / `workflow_events` tables (service already writes on trigger/callback).

## Webhook paths

| Workflow | Path | Method |
|----------|------|--------|
| Dispatcher | `/webhook/aiwp/dispatcher` | POST |
| Health check | `/webhook/aiwp/health-check` | POST |
| Client registration | `/webhook/aiwp/client-registration` | POST |
| Drive provisioning | `/webhook/aiwp/google-drive-provisioning` | POST |
| Drive upload | `/webhook/aiwp/google-drive-file-upload` | POST |
| Drive file management | `/webhook/aiwp/google-drive-file-management` | POST |
| Drive reconciliation | `/webhook/aiwp/google-drive-reconciliation` | POST |
| Next.js callback | `/api/webhooks/n8n/callback` | POST |

Drive credential details: [GOOGLE_DRIVE_CREDENTIALS.md](./GOOGLE_DRIVE_CREDENTIALS.md)
