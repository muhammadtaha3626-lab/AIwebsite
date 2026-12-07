# Live workflow status

Generated: 2026-11-30T14:10:00Z  
Host: `https://n8n.bestechvision.com`  
Method: webhook probe with full envelope + n8n execution inspection via API

## Verdict

| Layer | Result |
|-------|--------|
| Webhooks registered + active | **49/49** (00–48) |
| Immediate HTTP accept / structured response | **Working** on probed paths that reach Respond |
| Domain validation (rejects incomplete audit payload) | **Working** (expected hard fails) |
| Signed Next.js callback (Sign Callback) | **Broken on all** — see root cause |
| Meet / Zoom / Teams auto-transcript | **Intentionally blocked** (`not_configured`) |

### Root cause (callbacks)

`bind-live-secrets.mjs` replaced every `PASTE_SAME_SECRET_AS_N8N_WEBHOOK_HMAC_SECRET` occurrence, including the guard:

```js
if (!secret || secret === 'PASTE_SAME_SECRET_...') { throw ... }
```

After bind that becomes `secret === '<real secret>'`, which is always true, so Sign Callback always throws  
`HMAC secret missing` even though the secret is present.

## Status by workflow

Legend:

- **accept_ok** — webhook returns JSON; execution reaches Respond
- **blocked** — accept_ok + intentional `not_configured`
- **validate_ok** — engine runs; rejects incomplete/domain-missing probe (not a host crash)
- **hmac_fail** — Sign Callback fails (systemic bind bug)
- **health_ok** — health check only (no Sign)

| # | Workflow | Webhook | Callback | Notes |
|---|----------|---------|----------|-------|
| 00 | Error Handler | n/a (Error Trigger) | hmac_fail | Active; Sign has same bind bug |
| 01 | Workflow Dispatcher | accept_ok | hmac_fail | Envelope+Respond OK |
| 02 | Health Check | health_ok | n/a | `{"status":"ok"}` |
| 03 | Client Registration | accept_ok | hmac_fail | |
| 04 | Google Drive Provisioning | validate_ok | hmac_fail | Needs `required_folder_keys` |
| 05 | Google Drive File Upload | validate_ok | hmac_fail | Needs `x-aiwp-meta` |
| 06 | Google Drive File Management | validate_ok | hmac_fail | Needs `operation` |
| 07 | Google Drive Reconciliation | validate_ok | hmac_fail | Needs appProperties query |
| 08 | Manual Transcript Intake | accept_ok | hmac_fail | |
| 09 | Google Meet Transcript | blocked | hmac_fail | V-001 not configured |
| 10 | Zoom Transcript | blocked | hmac_fail | V-002 not configured |
| 11 | Teams Transcript | blocked | hmac_fail | V-003 not configured |
| 12 | Transcript Normalisation | accept_ok | hmac_fail | |
| 13 | AI Requirement Analysis | validate_ok | hmac_fail | Needs `project_id` |
| 14 | Requirement Change Detection | validate_ok | hmac_fail | Needs `requirement_version_id` |
| 15 | Requirement Approval | validate_ok | hmac_fail | Needs `requirement_version_id` |
| 16 | AI Provider Router | validate_ok | — | Unsupported provider on probe |
| 17 | OpenAI Generation | validate_ok | — | Needs `model` |
| 18 | Gemini Generation | validate_ok | — | Needs `model` |
| 19 | Claude Generation | validate_ok | — | Expects provider `anthropic` |
| 20 | Website JSON Validation | accept_ok | — | Structured validation errors |
| 21 | Website Generation Orchestrator | validate_ok | hmac_fail | Needs client+project |
| 22 | WordPress Website Generation | validate_ok | hmac_fail | Needs apply context |
| 23 | WordPress Page Update | validate_ok | hmac_fail | |
| 24 | WordPress Asset Sync | validate_ok | hmac_fail | |
| 25 | WordPress Preview Generation | validate_ok | hmac_fail | |
| 26 | Website Snapshot | validate_ok | hmac_fail | |
| 27 | Version Restoration | validate_ok | hmac_fail | |
| 28 | Version Integrity Check | validate_ok | — | |
| 29 | Elementor Change Capture | validate_ok | hmac_fail | |
| 30 | AI Website Revision | validate_ok | hmac_fail | |
| 31 | Website Conflict Detection | validate_ok | hmac_fail | |
| 32 | Website Sync Orchestrator | validate_ok | hmac_fail | |
| 33 | Client Asset Submission | validate_ok | hmac_fail | |
| 34 | Client Feedback | validate_ok | hmac_fail | |
| 35 | Client Revision Request | validate_ok | hmac_fail | |
| 36 | Client Approval | validate_ok | hmac_fail | |
| 37 | Client Notification | validate_ok | hmac_fail | |
| 38 | Website QA | validate_ok | hmac_fail | |
| 39 | Website Review | validate_ok | hmac_fail | |
| 40 | Publishing Authorisation | validate_ok | hmac_fail | Unexpected event_type on probe |
| 41 | Website Publishing | validate_ok | hmac_fail | |
| 42 | Post Publishing Verification | validate_ok | hmac_fail | |
| 43 | Scheduled Website Backup | validate_ok | hmac_fail | Hits Sign immediately |
| 44 | Database Backup | validate_ok | hmac_fail | Hits Sign immediately |
| 45 | Backup Integrity Verification | validate_ok | hmac_fail | Hits Sign immediately |
| 46 | Backup Recovery | validate_ok | hmac_fail | Hits Sign immediately |
| 47 | Workflow Failure Notification | validate_ok | hmac_fail | Hits Sign immediately |
| 48 | Integration Health Monitor | validate_ok | hmac_fail | Hits Sign immediately |

## Counts

- **Fully green E2E (webhook + signed callback):** 0  
- **Webhook path healthy (accept / health / blocked / validate):** 49 registered  
- **Systemic callback HMAC failure:** all Sign Callback workflows  
- **Provider stubs correctly blocked:** 09, 10, 11  

## Fix required

1. Change Sign Callback guard so it only rejects the literal placeholder string (not the live secret).  
2. Re-run `bind-live-secrets.mjs` + `replace-live-workflows.mjs`.  
3. Re-probe dispatcher + one callback into Next.js.
