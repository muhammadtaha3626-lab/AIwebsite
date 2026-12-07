# Master Prompt Assessment (2026-12-01)

**Purpose:** Map the master development prompt to this repository.  
**Rule:** Prefer existing implementations; do not rebuild working systems.  
**Canonical specs remain:** `PROJECT_REQUIREMENTS.md`, `ARCHITECTURE.md`, `DECISIONS.md`, `DEVELOPMENT_PLAN.md`, `ACCEPTANCE_REPORT.md`.

Where the master prompt differs from approved ADRs, **ADRs win** unless stakeholders explicitly authorise a change.

---

## 1. Repository assessment

### What this repo is

A mature multi-tenant agency platform (Next.js App Router + MUI, Supabase Auth/RLS, self-hosted n8n, WordPress/Elementor plugins, Playwright `qa-runner`). Delivery through **Phase 17** is documented; **production deploy is not authorised**.

| Area | Status | Evidence |
|------|--------|----------|
| Next.js + TS strict + MUI | **Exists** | `src/`, `package.json`, agency `(agency)` + `/admin` + `/portal` |
| Supabase migrations + RLS | **Exists** | `supabase/migrations/` (24 SQL files), `docs/DATABASE_SCHEMA.md` |
| Auth + roles (admin/staff/client) | **Exists** | profiles, memberships, staff grants, middleware |
| Client + project management | **Exists** | APIs + agency UI |
| Manual transcripts + review queue | **Exists** | workflow `08`, upload APIs |
| Meet/Zoom create + transcript paths | **Partial / gated** | `49`/`50` create; `09`/`10` fetch wired but `*_TRANSCRIPTS_BOUND` until live+consent; Teams `11` stub |
| Google Drive provision/upload | **Live-verified (partial)** | `04`–`07`; Client A ensure verified; Client B isolation pending |
| Requirements analysis via n8n | **Implemented / AI live pending** | `13`–`15`; providers stub until keys verified |
| Multi-provider website generation | **Implemented / AI live pending** | `16`–`21`; OpenAI `gpt-4.1` marked live_verified historically; others configured≠verified |
| Website JSON + Elementor plugins | **Exists / PoC pending staging** | `packages/website-schema`, `wordpress-plugin/*` |
| Versions, restore, sync, conflicts | **Exists** | services + workflows `26`–`32` |
| Client portal | **Exists** | `/portal/*` |
| QA + publish gates | **Exists / live WP pending** | `qa-runner`, workflows `38`–`42` |
| Backups + recovery | **Exists / restore unverified** | `43`–`46`; `restore_verified` false |
| Token-efficient AI context | **Exists** | ADR-039 |
| Design-concept PNG approval loop | **Gap vs master prompt** | No `design_versions` / dedicated design renderer; generation targets website JSON → WP |

### Master prompt Phase 1 vs this repo

Master **Phase 1 (Application foundation)** maps to repo **Phase 0–1 + auth/schema work already completed** through Phase 17. **Do not re-scaffold.** Foundation exit criteria are already met (lint/typecheck/tests/build historically green per Phase 17 report).

### Current operational focus (from `PROGRESS.md`)

Meeting provider enablement (ADR-040/041): Meet create live; transcript Drive ingest + auto-poller in repo; live Meet transcript deploy blocked on `N8N_API_KEY` / consent gates.

---

## 2. System architecture (as implemented)

```
┌──────────────────────┐     ┌─────────────────────┐     ┌──────────────────┐
│ /admin + (agency)    │     │ Next.js App Router  │     │ Supabase         │
│ /portal (client)     │────▶│ Route Handlers      │────▶│ Auth + Postgres  │
│ MUI dashboard        │     │ RBAC + Zod + outbox │     │ RLS + JSONB      │
└──────────────────────┘     └──────────┬──────────┘     └────────┬─────────┘
                                        │ signed webhooks         │
                                        ▼                         │
                               ┌────────────────────┐             │
                               │ n8n (self-hosted)  │◀────────────┘
                               │ workflows 00–51    │
                               └─────────┬──────────┘
          ┌──────────┬───────────┼───────────┬───────────┬────────────┐
          ▼          ▼           ▼           ▼           ▼            ▼
       AI APIs    Google      WP plugin   qa-runner   Drive/S3    Notifications
     (n8n only)   Drive       Elementor   Playwright  backups     (via n8n)
```

**Responsibility split (unchanged from `ARCHITECTURE.md`):**

| System | Owns |
|--------|------|
| Next.js | Auth, UI, RBAC, APIs, approvals, job enqueue |
| Supabase | Source of truth for clients, projects, versions, approvals, workflow runs |
| n8n | AI, Drive, WP orchestration, QA trigger, backups, notifications |
| WP + plugins | Staging/production render + native Elementor edit |
| qa-runner | Headless screenshots / QA (not design-concept renderer) |

**Hard rules already encoded:** AI only via n8n; no Cursor runtime AI; no publish without exact version + content hash + agency authority; immutable versions.

---

## 3. Complete data flow (current product path)

```text
Meeting / manual upload
  → transcript intake (08 / 09–11 gated / 51 poller)
  → client+project resolve (or manual_review_queue)
  → Drive meeting_transcripts + Supabase meetings/transcripts
  → requirements.analyze (13–15) via n8n AI
  → human requirement review/approval
  → website.generate (16–21) → validated website JSON
  → wordpress.website_generate (22–25) → staging Elementor pages
  → website.qa (38) → review (39)
  → client approval (36) + agency publishing authorisation (40)
  → publish (41) + post-verify (42)
  → snapshots / restore (26–28) / sync (29–32) / backups (43–46)
```

### Master-prompt design-first path (not fully implemented)

```text
Transcript → requirements → design concept (HTML/CSS prototype)
  → Playwright PNG desktop/mobile → design_versions
  → client Design Review approve/reject
  → ONLY THEN production code + website model
  → Elementor build → QA → final + agency publish
```

**Gap:** Repo collapses “design concept” and “production website JSON” into one generation studio path, with portal previews tied to website versions / WP staging rather than a locked design-concept artifact.

---

## 4. Database entity relationship (summary)

Canonical detail: `docs/DATABASE_SCHEMA.md` + migrations.

```text
auth.users ── profiles (role)
                 │
clients ◀── client_memberships / staff_client_access / invitations
   │
   ├── client_drive_folders / client_files
   ├── projects ── meetings ── transcripts
   │                 └── manual_review_queue
   ├── requirement_versions / brand_blueprints
   ├── ai_generation_jobs / ai_context_cache / ai_generation_limits
   ├── websites ── website_pages ── website_versions (immutable + hash)
   │                 ├── version_assets / qa_reports
   │                 ├── feedback / revision_requests / approvals
   │                 └── sync / conflict records
   ├── workflow_runs / workflow_events / webhook_replay_keys / idempotency
   ├── backups / integration_settings / audit_logs
   └── notifications (portal)
```

**Master-prompt tables not present as first-class entities:** `design_versions`, `design_previews`, separate `outbox_events` naming (repo uses workflow idempotency + runs), explicit `publishing_records` / `restoration_records` (covered by versions + approvals + workflow runs).

---

## 5. n8n workflow inventory

Repo uses numbered **`00`–`51`** (not master `01`–`17`). Full catalogue: `docs/N8N_WORKFLOWS.md`.

| Master prompt name | Closest repo artefact | Notes |
|--------------------|----------------------|-------|
| 01 Transcript Intake | `08` + `09`–`12` + `51` | Split by source; providers gated |
| 02 Client Storage Manager | `04`–`07` | Live OAuth bound for Drive |
| 03 AI Requirements Extraction | `13`–`15` | Live AI pending |
| 04 AI Design Concept Generation | **Missing as separate workflow** | Covered partially by `16`–`21` website JSON gen |
| 05 Design Revision | **Missing as design-only** | `30` AI website revision + portal revision |
| 06 Approved Design Code Generation | **Gate differs** | Generation not strictly “post design PNG approval” |
| 07 WordPress Elementor Build | `22`–`25` | |
| 08 Website QA | `38` | |
| 09 Website Publishing | `40`–`42` | |
| 10 Version Restoration | `27`–`28` | |
| 11 Client Asset Upload | `33` + Drive `05` | |
| 12 Elementor Synchronisation | `29`–`32` | |
| 13 Backup Scheduler | `43`–`46` | |
| 14 Error Handler | `00` + `47` | |
| 15 Notifications | `37` | Slack optional not primary (ADR-019) |
| 16 Outbox Dispatcher | `01` dispatcher + app idempotency | |
| 17 Final Website Revision | `30` / portal revision paths | |
| (extra) Meeting create | `49` Zoom, `50` Meet | Beyond master list |
| (extra) Health / registration | `02`, `03`, `48` | |

Structural validation: `npm run n8n:validate` covers authored JSON. Live import/bind remains an ops step.

---

## 6. API and webhook contracts

Canonical: `docs/API_CONTRACTS.md`. Prefix in this repo is mostly **`/api/v1/...`** (master examples omit `v1`).

| Master example | Repo equivalent |
|----------------|-----------------|
| `POST /api/transcripts/upload` | `POST /api/v1/transcripts/upload` |
| `POST /api/projects` | `POST /api/v1/clients/:clientId/projects` |
| `POST /api/designs/:id/approve` | **No design-version approve**; use requirement + version approvals |
| `POST /api/websites/:id/approve` | `POST /api/v1/versions/:versionId/approvals` + portal approvals |
| `POST /api/websites/:id/publish` | `POST /api/v1/versions/:versionId/publish` |
| `POST /api/versions/:id/restore` | `POST /api/v1/versions/:versionId/restore` |
| `POST /api/webhooks/n8n` | `POST /api/webhooks/n8n/callback` (+ trigger routes) |

Envelope: schema `1.0.0` with `event_id`, `event_type`, `client_id`, `project_id`, `correlation_id`, `idempotency_key`, HMAC + timestamp + replay keys.

---

## 7. Required external credentials

| Credential | Where | Status (as of PROGRESS notes) |
|------------|-------|-------------------------------|
| Supabase URL / anon / service role | Next.js env | In use; grants migration awareness |
| `N8N_BASE_URL` + `N8N_WEBHOOK_HMAC_SECRET` | Next + n8n | Bound pack / live HMAC history |
| `N8N_API_KEY` | Ops scripts | **Often missing** — blocks live workflow replace for Meet transcripts |
| Google Drive OAuth | n8n | Live (`eo6LLunBSAz0exP7`) |
| Google Calendar/Meet OAuth | n8n | Meet **create** live-verified |
| Zoom OAuth | n8n | Create bound; transcript fetch gated |
| Microsoft Teams | n8n | Not configured |
| OpenAI / Gemini / Anthropic | n8n only | Settings enabled; most `live_verified=false` |
| WordPress HMAC + staging/prod URLs | WP + n8n | Staging PoC still dependency-blocked |
| `AIWP_CRON_SECRET` | Next + workflow `51` | Needed for auto-poller |
| S3-compatible backup | Optional env | `not_configured` until set |
| Malware scanner | TBD | V-009 |

AI keys must **never** enter Next.js or `NEXT_PUBLIC_*`.

---

## 8. Unresolved technical dependencies / limitations

| ID | Topic | Limitation |
|----|-------|------------|
| V-001 | Google Meet transcripts | API/consent; repo fetch wired; `GOOGLE_MEET_TRANSCRIPTS_BOUND` until live+consent |
| V-002 | Zoom transcripts | Cloud recording/VTT path wired; still gated |
| V-003 | Teams transcripts | Stub |
| V-004/005 | Drive Shared Drive / SA | Parent ensure live for Client A; multi-client isolation check pending |
| V-006/007 | Elementor Free/Pro | Native edit PoC needs real WP; Pro features conditional |
| V-008 | Independent S3 backups | Optional; DR incomplete without it + restore drill |
| V-009 | Malware scan | Product not selected |
| — | Claude PNG images | Claude does **not** return native design PNGs; Playwright render required (master prompt §12–14) |
| — | Design-concept stage | Not a first-class state machine stage in current product |
| — | Meeting transcript latency | Providers often delay transcripts; poller + manual upload required |
| — | n8n host constraints | Some hosts block `$env` / Web Crypto — paste-HMAC pattern adopted |
| — | Production deploy | Explicitly unauthorised |
| — | Disposable restore drill | `restore_verified` remains false |

---

## 9. Phased implementation checklist

### Master prompt phases → repo reality

| Master phase | Repo status | Action |
|--------------|-------------|--------|
| 1 Foundation | **DONE** | No rebuild |
| 2 Transcript + storage | **Mostly DONE**; auto providers gated | Continue Meet/Zoom live enablement only when authorised |
| 3 AI requirements + design | Requirements **DONE path**; **design PNG concept missing** | Needs explicit ADR if adopting design-first |
| 4 Approval + revision | Version/requirement approvals **DONE**; design-version loop **gap** | Same |
| 5 Production code gen | Website JSON gen **DONE** (live AI pending) | Verify providers; do not duplicate |
| 6 WordPress/Elementor | Plugin + workflows **DONE**; staging UI blocked | Live WP harness |
| 7 QA + publishing | **DONE** in code; live WP/publish pending | No fake publish |
| 8 Continuous updates + restore | **DONE** in code; restore drill pending | Disposable drill |
| 9 Hardening | Phase 17 artefacts **DONE**; dual-JWT CI / restore / malware open | Ops + tests |

### Recommended next work (authorisation required)

1. **Continue current track:** Live Meet transcript bind (`N8N_API_KEY` + consent) — already in progress notes.  
2. **Or** stakeholder decision: adopt master-prompt **design-concept gate** as a new ADR + phase (schema, renderer service, portal Design Review, block generation until design approval).  
3. **Or** disposable backup restore drill + remaining live AI verification.  

**Do not** start irreversible production publish or full re-architecture without authorisation.

---

## 10. Security and multi-tenant isolation plan

Canonical: `docs/SECURITY.md`, `docs/SECURITY_REVIEW.md`.

### Layers (implemented / required)

1. **RLS** on tenant tables via `user_can_access_client` / write helpers.  
2. **Server Route Handlers** re-check session → profile → client/project.  
3. **Staff scoping** via `staff_client_access`; clients via `client_memberships` only.  
4. **n8n** re-validates ownership on callbacks; HMAC + timestamp + replay + idempotency.  
5. **WP plugin** HMAC + site↔project↔client binding.  
6. **AI context** client-scoped caches; no cross-client history; treat transcripts as untrusted (prompt injection).  
7. **Publish integrity** exact `version_id` + `content_hash`; agency final authority.  
8. **Secrets** service role / AI / Drive / WP never in browser.  
9. **SSRF** checks on QA/outbound URLs.  
10. **Audit logs** for sensitive actions.

### Isolation test bar (still open for live CI)

- Two distinct client accounts; Client A cannot read Client B via URL/API/storage path.  
- Unit/SQL harness exists; live dual-JWT automation still ILC per acceptance report.

---

## Feature matrix (master “definition of done” MVP)

| MVP step | Classification |
|----------|----------------|
| Transcript enters system | ITT (manual); ILC/BLK (auto) |
| n8n identifies client | ITT / ILC |
| Saved under permanent client + Drive | ILC (Drive live for tested client) |
| Claude extracts requirements | ILC |
| Visual design concept + PNG previews | **NI / PS** (no dedicated design renderer stage) |
| Client design approve/reject loop | **PS** (version/requirement approvals ≠ design-concept lock) |
| Production code only after design approval | **PS** — generation gated by product rules, not design PNG approval |
| Elementor staging build | ILC (needs WP) |
| QA | ILC |
| Final + agency publish | ITT gates / ILC live |
| Version preserve + return updates | ITT / ILC |

---

## Explicit non-claims

- This assessment does **not** authorise production deploy.  
- Integrations without live verification remain `not_configured` / ILC.  
- Master-prompt workflow filenames will **not** be renumbered; repo `00`–`51` is canonical.  
- Phase 1 foundation will **not** be regenerated.
