# Supabase

## Apply migrations

```bash
# With Supabase CLI linked to a disposable project:
npx supabase db push

# Or reset local stack:
npx supabase start
npx supabase db reset
```

## Test users (disposable)

Shared password for all five: **`TestPassword123!`**

| Email | Role |
|-------|------|
| `admin@test.aiwp.local` | `agency_admin` |
| `staff@test.aiwp.local` | `agency_staff` (clients A + B) |
| `staff-limited@test.aiwp.local` | `agency_staff` (client A only) |
| `client-a@test.aiwp.local` | `client` (Client A owner) |
| `client-b@test.aiwp.local` | `client` (Client B owner) |

**Auth users** (email/password) can be created/updated with:

```bash
node --env-file=.env.local scripts/seed-test-users.mjs
```

If `service_role` lacks table grants (profiles/clients 42501), apply migration
`20261126010000_service_role_identity_grants.sql` or paste
`supabase/seeds/test_users_profiles.sql` in the Supabase SQL Editor, then re-run the script.
Full one-shot SQL (auth + profiles): `supabase/seeds/test_users.sql`.

## Isolation tests

```bash
psql "$DATABASE_URL" -f supabase/tests/client_isolation.sql
# Then follow supabase/tests/rls_isolation_scenario.md with two client users.
```

## Types

```bash
npm run db:types
```

Service-role keys are server-only (`SUPABASE_SERVICE_ROLE_KEY`). Never expose them to the browser.
