# n8n Integration Foundation

Canonical operational guide: [`n8n/docs/INTEGRATION_GUIDE.md`](../n8n/docs/INTEGRATION_GUIDE.md)

## Target version

- **n8n 1.72.x**
- Docker image pin: `n8nio/n8n:1.72.1` (`n8n/docker-compose.yml`)

## Standard request envelope (`schema_version: 1.0.0`)

`event_id`, `event_type`, `schema_version`, `client_id`, `project_id`, `job_id`, `correlation_id`, `idempotency_key`, `timestamp`, `payload`

## Security

- HMAC-SHA256 over `${timestamp}.${rawBody}`
- Headers: `x-aiwp-signature`, `x-aiwp-timestamp`, `x-aiwp-correlation-id`
- Timestamp skew window: 5 minutes
- Replay keys in `webhook_replay_keys`
- Idempotency via `workflow_idempotency_keys` + unique `workflow_runs.idempotency_key`

## Async model

Long-running work executes in n8n. Next.js `POST /api/workflows/trigger` persists `workflow_runs` and returns immediately (HTTP 202). Browser requests are never held open for AI generation.

## Foundation workflows

| File | Purpose | Active by default |
|------|---------|-------------------|
| `00-error-handler.json` | Central error capture + callback | `false` |
| `01-workflow-dispatcher.json` | Envelope validate, accept, callback | `false` |
| `02-health-check.json` | Smoke health webhook | `false` |

## Runtime validation

Marked **pending** until a local/self-hosted n8n instance is available for import + execution tests.
