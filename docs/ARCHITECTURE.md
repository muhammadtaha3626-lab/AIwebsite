# Architecture

**Project:** AI-Powered Website Production Platform  
**Status:** Target architecture (Phase 1 baseline decisions applied — see `DECISIONS.md`)

---

## 1. System overview

```
┌─────────────────┐     ┌──────────────────┐     ┌─────────────────┐
│  /admin +       │     │  Next.js App     │     │  Supabase       │
│  /portal (MUI)  │────▶│  (App Router)    │────▶│  Auth + Postgres│
└─────────────────┘     │  Route Handlers  │     │  + RLS + JSONB  │
                        └────────┬─────────┘     └────────┬────────┘
                                 │ signed webhooks        │
                                 ▼                        │
                        ┌──────────────────┐              │
                        │  n8n (Docker,    │◀─────────────┘
                        │  self-hosted)    │
                        └────────┬─────────┘
     ┌───────────┬───────────────┼───────────────┬────────────┐
     ▼           ▼               ▼               ▼            ▼
  AI (via     Google Drive   S3-compatible   QA runner    WordPress
  n8n only)   Shared Drive   backups         (Docker +    (per-site
              + folder IDs                   Playwright)  staging/prod
                                                          + plugin)
```

### Responsibility split

| System | Owns |
|--------|------|
| Next.js (`web/`) | Auth session bridge, validation, RBAC, secure APIs, `/admin` + `/portal` UI |
| Supabase | Users, durable business state, RLS, working website JSONB + metadata |
| n8n (self-hosted Docker) | Automation, AI calls, Drive ops, backups, QA coordination |
| WordPress/Elementor | Per-client-site render/edit (Free first; Pro conditional); custom plugin |
| Google Drive | Primary client file store (Shared Drive preferred; folder IDs in Supabase) |
| S3-compatible storage | Independent backups, large immutable snapshots, screenshots, archives |
| QA runner | Long Playwright jobs (never inside frontend request handlers) |
| AI providers | Analysis/generation only via n8n |

**Runtime prohibition:** Cursor AI/APIs/credentials are not part of this architecture.

---

## 2. Identity and tenancy

- **Human Client ID:** verified unique email.
- **Internal ID:** permanent UUID (`clients.id`) used for all FKs.
- Email changes do not alter UUID, Drive folder ID, website history, or prior records.
- Multiple `website_projects` per client.
- App roles: **Super Admin**, **Agency Staff** (permission-based), **Client** (own records only). Invitation-based signup + email verification via Supabase Auth.

Isolation layers:

1. Supabase RLS by `client_id` / membership
2. Server-side ownership checks in Route Handlers
3. n8n workflow ownership re-validation
4. WordPress plugin callback authentication + client/site binding

Never trust client IDs from browsers, AI models, or unauthenticated webhooks.

---

## 3. Storage model

### Supabase
Structured records + **working website JSONB** and metadata: clients, projects, transcripts, requirements, versions metadata, approvals, QA, audit logs, Drive folder IDs, job references. Content integrity via **SHA-256** over deterministic JSON serialisation.

### Google Drive (primary client files)
Agency Google Workspace; prefer Shared Drive + OAuth; service account optional if org permits. One permanent parent folder per client (`google_drive_folder_id`). Subfolders by folder ID: transcripts, requirements, brand assets, website projects, versions, feedback, approvals, backups. Ensure: check → lock → create if missing → persist IDs → reconcile.

### Object storage (S3-compatible)
Large immutable snapshots, screenshots, backup archives. Proposed retention 30 daily / 12 monthly — **no automatic deletion until policy approved**.

### Transcripts
Manual upload first. Meet/Zoom/Teams auto-retrieval later and account-conditional (`DECISIONS.md` V-001–V-003).

---

## 4. Transcript and requirements pipeline

1. Ingest (provider webhook / poll / manual upload) → n8n or Next.js upload API
2. Store original immutable transcript (Drive file + Supabase metadata)
3. Resolve client/project; if ambiguous → `manual_review_queue`
4. Requirement analysis job (n8n → selected AI provider)
5. Produce proposed requirement/brand blueprint delta
6. Human review for conflicts / important changes
7. Approve → new immutable requirement version

Context for AI must be scoped to the relevant client and approved artefacts only.

---

## 5. Website generation and Elementor

1. Authorised user selects provider + model (no silent failover).
2. Next.js validates request, creates generation job, triggers n8n.
3. n8n gathers approved requirements, brand blueprint, assets, prior version JSON (minimum necessary).
4. AI returns payload conforming to **website JSON schema** (`WEBSITE_SCHEMA.md`).
5. Platform validates schema + component registry; unsupported nodes flagged.
6. WordPress plugin maps supported components → native Elementor structures.
7. Immutable website version snapshot stored (JSON + Elementor data + hashes + references).

### Shared representation
Platform-independent website JSON is the integration contract. Elementor is a rendering/editing surface, not the sole source of truth.

### Two-way sync
- Supported Elementor saves emit events with stable component IDs, base version ID, content hash.
- Before AI revision: fetch latest saved state; detect conflicts; never silent overwrite.
- Unresolved conflicts → human review queue.

---

## 6. Versioning, restore, publish

- Snapshots immutable; feedback/QA/approvals are related rows.
- Restore copies snapshot into a **new** version on staging; never deletes newer versions; verifies assets.
- Publish requires approval of exact `version_id` + `content_hash`; modification invalidates approval; agency final authority.

---

## 7. Admin vs client surfaces

Same Next.js app (`web/`), role-scoped routes and RLS:

- **`/admin`:** Super Admin (all clients/projects/websites/files/transcripts/versions/approvals/workflows/AI usage/integrations/backups); Agency Staff with granular permissions. Not a client-only product.
- **`/portal`:** Clients — authorised records only (uploads, content, previews, feedback, revision requests, approvals). No agency settings, credentials, or workflow logs.
- Integration status must reflect reality or `not_configured`.

---

## 8. Security architecture (summary)

- Secrets: env/server + n8n credentials; never client bundles.
- Signed webhooks: signature, timestamp, replay window, idempotency keys.
- Zod validation on external inputs.
- Untrusted: transcripts, uploads, site content, AI output.
- No execution of arbitrary AI-generated PHP/JS.
- Audit trail for sensitive actions.

Details: `SECURITY.md`.

---

## 9. Testing and QA

- **Vitest:** unit/integration in the Next.js app / `tests/`.
- **Playwright:** UI flows; long QA jobs run in **`qa-runner/`** (Docker), coordinated by n8n — not in Route Handlers.
- **ESLint + `tsc --noEmit`:** CI gates.

---

## 10. Repository layout

```
.cursor/rules/
docs/
src/app/                # Next.js App Router (/admin, /portal, APIs)
src/components/
src/features/
src/lib/
src/services/
src/types/
src/theme/
src/config/
supabase/migrations/
supabase/tests/
n8n/workflows/
n8n/docs/
wordpress-plugin/
qa-runner/
tests/
```

Package manager: **npm** at repo root with committed `package-lock.json`.

---

## 11. Early Elementor PoC in the architecture

The PoC proves the JSON ↔ Elementor bridge before scaling generation:

- Minimal schema page → native Elementor import → stable IDs → save event echo.
- Unblocks full generation, sync, and version restore phases.
