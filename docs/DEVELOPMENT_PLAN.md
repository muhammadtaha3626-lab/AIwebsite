# Development Plan

**Project:** AI-Powered Website Production Platform  
**Method:** Phase-based delivery  
**Rule:** Implement only the currently requested phase. Do not automatically proceed to the next phase.

---

## Phase 0 — Documentation and Cursor rules — DONE

**Goal:** Permanent specs and agent rules; no application code.

**Deliverables:**
- `.cursor/rules/*.mdc` (project, frontend, backend, security, n8n, wordpress)
- `docs/PROJECT_REQUIREMENTS.md`, `ARCHITECTURE.md`, `DATABASE_SCHEMA.md`, `API_CONTRACTS.md`, `N8N_WORKFLOWS.md`, `WEBSITE_SCHEMA.md`, `DEVELOPMENT_PLAN.md`, `SECURITY.md`, `PROGRESS.md`, `DECISIONS.md`

**Exit criteria:** Requirements preserved; unresolved dependencies listed; next phase recommended.

---

## Phase 1 — Project Foundation — DONE

**Goal:** Runnable Next.js under `src/` + TypeScript strict + MUI Dashboard template shell + foundation libs.

**Deliverables:**
- Next.js App Router (`src/app`), TypeScript strict, npm, root `package-lock.json`
- Material UI + Emotion; `/admin` and `/portal` shells
- Env validation, server-only modules, shared errors, health endpoint
- Dirs: `src/{components,features,lib,services,types,theme,config}`, `supabase/{migrations,tests}`, `n8n/{workflows,docs}`, `wordpress-plugin`, `tests`, `docs`
- ESLint, Vitest, Playwright; `.env.example`; README; gitignore
- No business modules

**Exit criteria:** Lint, typecheck, tests, and production build pass.

---

## Phase 2 — Elementor Technical PoC — DONE (live UI blocked pending staging)

**Goal:** Prove native Elementor mapping + snapshot restore on disposable WP (resequenced ahead of Supabase by ADR-022).

**Deliverables:** PoC schema/fixture, `aiwp-elementor-bridge` plugin, adapters, authenticated REST, harnesses, manual checklist. Live UI checks blocked without PHP/WP.

---

## Phase 2b — Supabase auth, schema foundation, RLS (next when requested)

**Goal:** Durable identity and tenancy.

**Deliverables:**
- Supabase project linkage (docs for local/prod)
- Migrations for `clients`, `profiles`, `website_projects`, audit, idempotency/locks
- Auth integration; roles; RLS policies
- Client CRUD APIs with email verification path (mechanism per `DECISIONS.md`)
- Email change without UUID/Drive mutation tests

**Exit criteria:** Isolated client data proven by tests; service role not in client bundle.

---

## Phase 3 — Google Drive folder ensure via n8n

**Goal:** Permanent per-client Drive parent + subfolders.

**Deliverables:**
- Importable `ensure-client-drive-folder` workflow JSON
- App trigger + signed webhook callbacks
- Store folder IDs; locking; idempotency; reconciliation
- Agency UI: real folder status (`not_configured` / `ready` / error)

**Exit criteria:** Duplicate create stress test does not create duplicate parents.

---

## Phase 4 — Elementor proof-of-concept (GATE)

**Goal:** Prove native Elementor mapping and sync hooks before full generation.

**Deliverables:**
- `packages/website-schema` minimal JSON Schema + TS types
- Custom WordPress plugin: import supported components → **native** Elementor structures
- Stable component IDs; unsupported reporting
- Capture supported Elementor save event → platform representation
- PoC page: hero + services + CTA (not one HTML widget)
- Document Elementor free vs Pro limitations discovered

**Exit criteria:** Round-trip demo checklist passed; architecture decision updated for sync approach.

**This phase is mandatory before scaling AI generation or two-way sync.**

---

## Phase 5 — Transcripts and manual review queue

**Goal:** Immutable transcript storage + linking.

**Deliverables:**
- Manual upload API + Drive storage
- Transcript metadata tables/UI
- Manual review queue for ambiguous identity
- Provider webhook stubs with security; enable providers only when capabilities confirmed

**Exit criteria:** Manual path production-ready; automatic providers documented as configured or blocked by dependency.

---

## Phase 6 — Requirement analysis via n8n AI

**Goal:** Continuous, versioned requirements with human review.

**Deliverables:**
- Requirement/brand version tables + UI review/approve
- n8n analysis workflow for GPT/Gemini/Claude (selected provider)
- Conflict/missing-info surfaces
- Prompt version recording

**Exit criteria:** New meeting updates context; conflicts require human review; no silent multi-provider send.

---

## Phase 7 — Website generation pipeline

**Goal:** Provider-selected generation → validated website JSON → WP apply → immutable version.

**Deliverables:**
- Generation jobs API + UI provider/model picker
- n8n generation workflow; schema validation; registry checks
- Version historian UI (metadata; snapshots immutable)
- Token usage recording when available

**Exit criteria:** Failure does not failover providers; versions hash-stable.

---

## Phase 8 — Two-way sync and conflict UX

**Goal:** AI + supported Elementor edits without silent overwrite.

**Deliverables:**
- Base version + hash checks before AI apply
- Conflict detection → review queue + agency UI
- Stable ID continuity tests

**Exit criteria:** Concurrent edit scenarios covered by automated tests.

---

## Phase 9 — Client portal

**Goal:** Client uploads, content, previews, feedback, approvals — isolated.

**Deliverables:**
- Portal routes with client RBAC
- Asset upload validation
- Preview + feedback + revision request + approval flows
- Explicit denial of agency settings/credentials/logs

**Exit criteria:** Cross-client access tests fail closed.

---

## Phase 10 — QA, approvals, publish, restore

**Goal:** Gated publishing and safe restore.

**Deliverables:**
- Automated QA workflow + human review mandatory UX
- Approvals bind `version_id` + `content_hash`
- Publish workflow; invalidation on modification
- Restore → new version → staging → fresh approval

**Exit criteria:** Cannot publish without matching approval; restore never deletes newer versions.

---

## Phase 11 — Backups and recovery

**Goal:** Scheduled n8n backups + integrity + procedures.

**Deliverables:**
- Backup workflow JSON; configurable independent storage
- Status UI; integrity verification
- Recovery runbook in docs
- No backup deletion without explicit retention policy

**Exit criteria:** Documented recovery drill succeeds in staging.

---

## Phase 12 — Hardening and production readiness

**Goal:** Security review, Playwright critical paths, operational polish.

**Deliverables:**
- Threat model pass against `SECURITY.md`
- Full ESLint/tsc/Vitest/Playwright green
- Audit trail coverage for sensitive actions
- Remove any temporary stubs; no pretend integrations

**Exit criteria:** Production launch checklist signed off by agency stakeholders.

---

## Dependency-driven reorder rules

- If Elementor Pro features are required for headers/forms, record in `DECISIONS.md` and adjust PoC scope — do not fake support.
- If a transcript provider cannot be automated, keep manual upload and leave provider workflow disabled.
- If backup storage choice is pending, implement Drive-side snapshots first and mark independent storage `not_configured`.
