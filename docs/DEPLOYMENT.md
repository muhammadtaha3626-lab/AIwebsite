# Deployment guide

**Do not deploy to production without explicit authorisation.**

## Components

| Component | Target |
|-----------|--------|
| Next.js | Node 22+ hosting (Vercel, Cloud Run, VM, or container) |
| Supabase | Hosted project or self-hosted Postgres + Auth |
| n8n | Self-hosted Docker **1.72.x** (`n8n/docker-compose.yml`) |
| WordPress | Separate install per client site + `aiwp-wp-integration` plugin |
| Google Cloud / Workspace | Agency Shared Drive + OAuth (or SA if org permits) |
| AI providers | Keys only in n8n Credential Manager |
| Backup storage | Optional S3-compatible bucket (`BACKUP_S3_*`) |

## Next.js

1. Set production env (see Environment variables).
2. `npm ci && npm run build && npm start` (or platform build command).
3. Ensure HTTPS; set secure cookie domain for Supabase SSR.
4. Do not expose service-role key or AI keys to the browser.

## Supabase

1. Create project; apply migrations in order under `supabase/migrations/`.
2. Run seeds only in non-production (`supabase/seeds/`).
3. Confirm RLS enabled (`supabase/tests/client_isolation.sql` on disposable DB).
4. Configure Auth redirect URLs for `/login` and `/register`.

## n8n

1. Deploy `n8n/docker-compose.yml` (n8n + qa-runner).
2. Set `AIWP_CALLBACK_BASE_URL`, `AIWP_HMAC_SECRET`, encryption key.
3. Import workflows `00`–`48`; keep inactive until credentials bound.
4. Follow `n8n/docs/CREDENTIAL_BINDING.md`.
5. Activate health-check first; verify signed callback.

## WordPress plugin

1. Install `wordpress-plugin/aiwp-wp-integration` on staging, then production.
2. Set site key, client/project IDs, HMAC secret matching n8n/Next.js.
3. Complete `MANUAL_NATIVE_EDIT.md` before claiming Elementor native editability.

## Google Cloud / Drive

1. Agency Workspace Shared Drive; OAuth preferred.
2. Bind credentials in n8n; never in Next.js client.
3. Run two-client isolation harness when credentials available.

## AI provider credentials

Store OpenAI, Gemini, and Anthropic credentials **only** in n8n. Do not put keys in Supabase rows, Next.js `NEXT_PUBLIC_*`, or workflow JSON.

## Environment variables (summary)

### Next.js server

| Variable | Required | Notes |
|----------|----------|-------|
| `NEXT_PUBLIC_SUPABASE_URL` | Yes (prod) | |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Yes (prod) | RLS still enforced |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes (prod) | Server only |
| `N8N_BASE_URL` | For automation | |
| `N8N_WEBHOOK_HMAC_SECRET` | For automation | ≥16 chars |
| `BACKUP_S3_ENDPOINT` / `BUCKET` / keys | Optional | Independent backups |

### n8n

| Variable | Notes |
|----------|-------|
| `AIWP_CALLBACK_BASE_URL` | Next.js origin |
| `AIWP_HMAC_SECRET` | Match Next.js HMAC |
| `AIWP_QA_RUNNER_URL` | QA runner |

## Backup storage

- Configure S3-compatible storage when ready (V-008).
- Until configured, status remains `not_configured`.
- Do not enable retention auto-delete until policy approved (`docs/RECOVERY.md`).

## Production gate

Explicit written authorisation required before:

- Pointing DNS at production Next.js
- Activating production publish workflows
- Writing to production WordPress
- Approving retention deletion
