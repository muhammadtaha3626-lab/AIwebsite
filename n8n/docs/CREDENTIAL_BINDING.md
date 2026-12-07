# n8n credential binding (manual)

All workflows ship with `"active": false` and **no embedded secrets**. Bind credentials in the target n8n environment before activation.

**Runtime import/execution is not claimed complete until performed against the agency’s n8n instance.**

## Shared environment

| Variable | Where | Purpose |
|----------|--------|---------|
| `AIWP_CALLBACK_BASE_URL` | n8n | Next.js origin reachable from n8n |
| `AIWP_HMAC_SECRET` | n8n | HMAC for signed callbacks to Next.js |
| `N8N_BASE_URL` | Next.js | n8n origin for outbound triggers |
| `N8N_WEBHOOK_HMAC_SECRET` | Next.js | Must match `AIWP_HMAC_SECRET` |
| `AIWP_QA_RUNNER_URL` | n8n | Playwright QA runner (`http://qa-runner:8090`) |
| `AIWP_BACKUP_LIVE` | n8n | `true` only after real backup/recovery steps are wired (else 43–46 callback `failed` / not_configured) |
| `AIWP_BACKUP_ENQUEUE_URL` | n8n | Next.js URL for schedule ticks on `43`/`44` |
| `AIWP_HEALTH_ENQUEUE_URL` | n8n | Next.js URL for schedule ticks on `48` |
| `AIWP_SCHEDULE_ENQUEUE_URL` | n8n | Optional fallback enqueue URL |

## Workflows requiring manual credential binding

| Workflows | Credential / binding |
|-----------|----------------------|
| `04`–`07` Drive | Google OAuth (preferred) or service account — Shared Drive |
| `09` Google Meet | Meet / Drive transcript APIs (V-001). **Sign Callback** must use paste-HMAC (same as `00`) — this host blocks `$env` / Web Crypto in Code nodes |
| `10` Zoom | Zoom OAuth + transcript scope (V-002). Same paste-HMAC Sign Callback requirement as `00`/`09` |
| `11` Teams | Microsoft Graph + consent (V-003). Same paste-HMAC Sign Callback requirement as `00`/`09` |
| `49` Zoom meeting create | Zoom OAuth (`AIWP_ZOOM_OAUTH_CREDENTIAL_ID`, live id `oLXqvizFbBC1RNsX`); `meeting:write`; flip `ZOOM_MEETING_CREATE_BOUND` only after live create |
| `50` Google Meet create | Google **Calendar** OAuth2 in n8n (`googleCalendarOAuth2Api`) — **not** Drive. Enable Calendar + Meet APIs; reconnect OAuth with calendar scopes; bind on **Create Calendar Event**; flip `GOOGLE_MEET_MEETING_CREATE_BOUND` only after live `hangoutLink` |
| `13`–`15` Requirements | OpenAI / Gemini / Anthropic in n8n Credential Manager |
| `16`–`21` Generation | Same AI credentials; model IDs from catalogue |
| `22`–`25` WordPress | `AIWP_WP_HMAC_SECRET` + per-site URL/key |
| `29`–`32` Sync | WP HMAC + AI credentials |
| `38` QA | QA runner URL/secret; staging host allowlist |
| `41`–`42` Publish | WP production credentials |
| `43`–`46` Backups | Drive/S3 as needed; `AIWP_BACKUP_LIVE`, `AIWP_BACKUP_ENQUEUE_URL` for schedules |
| `48` Health | `AIWP_HEALTH_ENQUEUE_URL`; keep probes `not_configured` until live-verified |

Import order for `43`–`48`: see [`WORKFLOWS_43_48_REVIEW.md`](./WORKFLOWS_43_48_REVIEW.md).

Foundation `00`–`03`, portal `33`–`37`, and notification `47` need only HMAC + callback URL once shared env is set.

## Host constraint (bestechvision / blocked `$env`)

This n8n host **blocks `$env` in Code nodes** and has **no Web Crypto**. All Sign Callback / Verify Inbound HMAC Code nodes use **paste-HMAC** (same as `00-error-handler`): open the node and paste `N8N_WEBHOOK_HMAC_SECRET` into the `secret` constant. Do not commit the real value. Feature flags such as Drive/backup “live” switches are local Code constants (`'false'` until verified).

### Local bind for import (recommended)

```bash
node n8n/scripts/bind-live-secrets.mjs
```

Writes **`n8n/workflows-bound/`** (gitignored) with HMAC from `.env.local` + callback URL. Import that folder into n8n, then Publish. Never commit `workflows-bound`.

Tracked `n8n/workflows/*.json` may hardcode the public callback URL; they keep the HMAC **placeholder** only.

## Import checklist (target n8n)

1. Import `n8n/workflows/*.json` (00–48) into n8n **1.72.x**.
2. Bind credentials listed above; never paste keys into JSON.
3. Activate `02-health-check` first; confirm signed callback round-trip.
4. Activate remaining workflows per environment (staging before production).
5. Record results in `docs/ACCEPTANCE_REPORT.md` live-verification section.

## Network hardening

- Restrict n8n webhook ingress (VPN / private network / reverse-proxy auth).
- Exported workflows do **not** yet verify inbound HMAC on n8n webhooks — treat network isolation as mandatory until inbound verification nodes are added.
- If `AIWP_CALLBACK_BASE_URL` uses a **free ngrok** host (`*.ngrok-free.dev`), callback HTTP Request nodes must send header `ngrok-skip-browser-warning: true` or n8n gets the interstitial HTML and fails with “request is invalid”. Paid/custom domains do not need this.
