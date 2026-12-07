# Installation guide

Local / staging setup. **Not a production deploy authorisation.**

## Prerequisites

- Node.js 22+
- npm
- Docker (for n8n + qa-runner)
- Supabase CLI or hosted project
- Optional: WordPress + Elementor Free staging site

## 1. Application

```bash
git clone <repo>
cd AIwebsite
npm ci
cp .env.example .env.local   # if present; otherwise create from docs/DEPLOYMENT.md
```

Fill `.env.local` with Supabase URL/anon/service keys and optional n8n HMAC values. Never commit secrets.

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

```bash
npm run dev
```

Open `http://localhost:3000`.

## 2. Database

```bash
# Apply all migrations through 20261126060000_backups_monitoring.sql
supabase db push
# or: supabase migration up
```

Optional isolation check on disposable DB:

```bash
psql "$DATABASE_URL" -f supabase/tests/client_isolation.sql
```

Seed test users only in non-prod:

```bash
npm run db:seed-users
```

## 3. n8n + QA runner

```bash
cd n8n
docker compose up -d
```

Import `n8n/workflows/*.json` in the UI. Bind credentials per `n8n/docs/CREDENTIAL_BINDING.md`. Leave workflows inactive until configured.

Validate JSON locally:

```bash
npm run n8n:validate
```

## 4. WordPress plugin

1. Zip/copy `wordpress-plugin/aiwp-wp-integration` into WP plugins.
2. Activate; configure HMAC + site identity.
3. Use staging only until publish gates and manual Elementor checklist pass.

## 5. Smoke

```bash
npm run test:e2e
curl -s http://localhost:3000/api/health
```

Health reports `phase: 17`. Integrations show `not_configured` until live-verified.
