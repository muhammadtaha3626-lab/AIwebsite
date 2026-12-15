# Decisions

**Project:** AI-Powered Website Production Platform  
**Purpose:** Architecture Decision Records (ADRs) and unresolved dependencies  
**Rule:** Document choices here; do not invent capabilities for open items

---

## Accepted decisions (baseline)

### ADR-001 — Split of responsibilities
- **Decision:** Next.js for auth/validation/APIs/UI; Supabase for durable state + Auth/RLS; n8n for all automated business orchestration and all runtime AI calls; WordPress/Elementor for render/edit; Google Drive for permanent client file blobs; S3-compatible storage for independent backups.
- **Status:** Accepted

### ADR-002 — Client identity model
- **Decision:** Verified unique email = human-readable Client ID; permanent UUID = relational ID. Email changes do not alter UUID, Drive folder ID, history, or prior records. Multiple website projects per client.
- **Status:** Accepted

### ADR-003 — Google Drive (agency Workspace)
- **Decision:** Agency-owned Google Workspace. Prefer Shared Drive with OAuth. Support service account where the organisation’s configuration permits. One permanent parent folder per client; store actual folder IDs in Supabase; lock + idempotency + reconciliation.
- **Status:** Accepted
- **Live verification (2026-11-30):** OAuth credential “Google Drive account” bound on n8n Drive HTTP nodes; Client A parent + 9 standard subfolders provisioned via workflow `04` and recorded in `client_drive_folders` (`ready`). SA path still unused.

### ADR-004 — AI only via n8n
- **Decision:** OpenAI GPT, Google Gemini, and Anthropic Claude invoked exclusively from n8n. No runtime AI inside Next.js. No Cursor AI/APIs/credentials in runtime. No silent provider failover. Shared validated website JSON schema for all providers. AI keys only in n8n credential manager.
- **Status:** Accepted

### ADR-005 — Website representation
- **Decision:** Platform-independent website JSON is the shared contract; custom WP plugin maps a controlled registry to native Elementor structures; whole-site single HTML widget is forbidden; unsupported components must be explicit.
- **Status:** Accepted

### ADR-006 — Version immutability and publish gate
- **Decision:** Version content snapshots are immutable; feedback/QA/approvals are related records. Restore creates a new version from saved data (not AI recreation), staging first, fresh approval. Publish requires exact version + content hash approval; modifications invalidate prior approval; agency has final publish authority.
- **Status:** Accepted

### ADR-007 — UI stack and MUI Dashboard template
- **Decision:** Material UI + Emotion exclusively. Baseline: official free [MUI Dashboard template](https://mui.com/material-ui/getting-started/templates/dashboard/) ([source](https://github.com/mui/material-ui/tree/master/docs/data/material/getting-started/templates/dashboard)). MUI Community components only (including MUI X Data Grid Community). React Hook Form + Zod. No Tailwind/Bootstrap; no paid/unlicensed templates; no fake metrics or pretend integrations.
- **Color scheme:** Light = white + blue; dark = black + blue. Central `appTheme` drives landing, auth/login, agency shell, and portal — no separate teal/green auth palette.
- **License note:** Material UI templates are MIT (same as MUI) — verify on copy; reuse theme/layout patterns.
- **Status:** Accepted

### ADR-008 — Early Elementor PoC gate
- **Decision:** Validate Elementor mapping/save flows via early PoC before scaling sync. Use stable component IDs, content hashes, version tracking, and reconciliation. Never silently overwrite manual edits. Document unsupported components. Start on Elementor Free; Pro features conditional on license/components.
- **Status:** Accepted
- **Pending live verification:** Save-event hook reliability and UI editability on target Elementor versions.

### ADR-022 — Phase 2 executed as Elementor PoC (resequence)
- **Decision:** At stakeholder request, Phase 2 delivers the Elementor technical PoC (plugin + schema + harness) before Supabase auth/RLS. Supabase foundation is deferred to the next requested phase.
- **Status:** Accepted

### ADR-023 — Elementor PoC live validation blocked on current machine
- **Decision:** Deliver plugin, `0.1.0-poc` schema/fixture, authenticated REST import/snapshot/restore, Node + PHP harnesses, and manual checklist. **Do not claim Elementor compatibility** until disposable staging completes the seven UI checks in `docs/ELEMENTOR_POC.md`.
- **Evidence:** No PHP/WordPress runtime on the Phase 2 development host; Node preflight marks `liveValidation: blocked`.
- **Status:** Accepted (blocked pending staging)

### ADR-024 — Premium MUI dashboard shell (Phase 3)
- **Decision:** Adapt the official free MUI Dashboard template (MIT) for agency `/dashboard…` routes and a separate `/portal` layout. Use MUI X Data Grid Community. Dashboard numbers are labelled development fixtures only — never presented as live production metrics. No backend business logic in Phase 3.
- **Status:** Accepted

### ADR-025 — Authz via profiles + memberships (Phase 4)
- **Decision:** Roles are `agency_admin`, `agency_staff`, `client` stored on `profiles`. Client access via `client_memberships`; staff via `staff_client_access`. Never authorise from user-editable auth metadata. RLS on all client-specific tables; clients denied workflow logs and integration settings.
- **Status:** Accepted

### ADR-026 — n8n integration foundation (Phase 5)
- **Decision:** Self-hosted n8n **1.72.x** is the sole automation/AI orchestrator. Next.js uses a reusable signed async integration service (`trigger` → 202 + Supabase `workflow_runs`; `callback` verifies HMAC, timestamp skew, replay, idempotency). Standard envelope schema `1.0.0`. Foundation workflows `00`/`01`/`02` export inactive with credential placeholders only. Browser requests never wait for AI completion.
- **Evidence:** Local n8n health probe failed on Phase 5 host → runtime import/execution marked **pending**. Callback path requires explicit `GRANT` of DML on `webhook_replay_keys` / `workflow_idempotency_keys` / `workflow_runs` / `workflow_events` to `service_role` (migration `20261125180000`); without it inserts surface as "Failed to claim replay key."
- **Status:** Accepted

### ADR-027 — Client management + registration workflow (Phase 6)
- **Decision:** Agency MUI client module owns CRUD/archive/profile tabs. Permanent UUID; normalised unique email; email changes append history and never rewrite FKs/Drive IDs. Create inserts once in Next.js then fires idempotent n8n `03-client-registration` (`client-registration:{clientId}`). UI shows real `provisioning_status` including `not_configured` when n8n/Drive are unbound — never fabricate connected/ready Drive state.
- **Status:** Accepted

### ADR-028 — Google Drive via n8n only (Phase 7)
- **Decision:** All automated Drive operations run in n8n workflows `04`–`07`. Agency Shared Drive with OAuth preferred (SA optional). Exactly one parent folder per client UUID stored in Supabase; subfolder IDs in `client_drive_folders.folders`; identity via Drive IDs + `appProperties.aiwp_client_id` (never folder names). Concurrent ensure uses locks + `drive-provision:{clientId}`. Partial Drive-vs-DB failures go to reconciliation. Downloads use hashed grants + n8n stream proxy — no public ACLs; large uploads/downloads are streamed (not fully buffered in Next.js).
- **Live verification (2026-11-30):** Workflows `04`–`07` replaced with Drive HTTP + OAuth; HMAC callbacks via Code `helpers.httpRequest` (HTTP Request raw-body was sending empty). Normalize maps all Create Subfolder items by folder `name`/`aiwp_folder_key`. Client A Ensure live-verified (`ready`, 9 folders). Client B two-client isolation check still pending (V-005).
- **Implementation note:** `build-live-drive-workflows.mjs` is the generator; bind via `bind-live-secrets.mjs` (`AIWP_GOOGLE_DRIVE_OAUTH_CREDENTIAL_ID`) then `replace-live-workflows.mjs`.
- **Status:** Accepted

### ADR-029 — Transcripts: manual first, providers gated (Phase 8)
- **Decision:** Manual transcript intake is always available with format/size/content validation, SHA-256 duplicate detection, immutable originals in Drive `meeting_transcripts`, and metadata in Supabase. Client matching uses verified participant emails only — never meeting titles. Ambiguous items go to `manual_review_queue`. Google Meet / Zoom / Teams workflows (`09`–`11`) stay inactive and `not_configured` until live permissions and consent are verified; not every meeting is assumed to have a transcript.
- **Status:** Accepted

### ADR-030 — AI requirement analysis via n8n only (Phase 9)
- **Decision:** Requirement extraction runs exclusively through n8n workflows `13`–`15`. Next.js builds a bounded context (approved requirements, capped prior transcripts, brand, website metadata), validates AI JSON against schema `1.0.0`, detects changes/conflicts, and stores `pending_review` versions only. Transcript text is untrusted input. Confirmed facts and AI assumptions are stored separately. Human approve/reject/edit is mandatory; approving supersedes the prior approved row without rewriting its payload. Context character caps minimise tokens.
- **Status:** Accepted

### ADR-031 — Multi-provider AI Generation Studio (Phase 10)
- **Decision:** OpenAI, Gemini, and Anthropic are the only runtime providers; all calls execute in n8n (`16`–`21`). Cursor is forbidden. Model IDs are catalogue-driven (`ai_provider_settings`) and never assumed to be “latest”. All providers return the same website JSON schema `1.0.0` and shared AI response contract `1.0.0`. Next.js validates structure, rejects unsupported/forbidden components, does not execute AI code, applies bounded validation retries, records token usage/cost estimates when metadata exists, and enforces configurable generation limits. Provider stubs must not be reported as live-verified integrations (`live_verified` / `integration_status`).
- **Status:** Accepted

### ADR-032 — WordPress / Elementor production integration (Phase 11)
- **Decision:** Keep PoC plugin `aiwp-elementor-bridge` intact. Ship production plugin `aiwp-wp-integration` that preserves PoC Free mappings and extends the controlled registry (composites Free-safe; Pro widgets gated). HMAC + site identity bind each WP install to one client/project; cross-client applies are rejected. All generation writes target draft/staging only — never whole-site HTML widgets or arbitrary PHP. n8n workflows `22`–`25` orchestrate apply/update/asset/preview. Native Elementor editability stays `pending_manual` until MANUAL_NATIVE_EDIT checklist passes.
- **Status:** Accepted
- **Pending live verification:** Native Elementor editing on disposable staging (see plugin docs).

### ADR-033 — Immutable website versions and restore (Phase 12)
- **Decision:** Website versions are provider-independent immutable snapshots with transactional `allocate_website_version_number`, idempotency keys (retry-safe), content hash + integrity checksum, asset/dependency manifests, and Drive `website_versions` snapshot paths. Feedback/QA/approvals are related records only. Restore copies saved snapshot data into a **new** version (`origin=restore`, `restored_from_version_id`), never AI-regenerates, never deletes newer versions, then runs staging restore + fresh QA/approval via n8n `26`–`28`.
- **Status:** Accepted

### ADR-034 — Two-way AI ↔ Elementor sync (Phase 13)
- **Decision:** Shared website JSON is the platform-independent representation; Elementor is rendering/editing only. Sync is limited to the validated supported component registry. Elementor saves emit signed webhooks with stable `aiwp_platform_id`s; reverse mapping produces component-level patches. AI revisions use optimistic concurrency (base version vs latest); overlapping fields create open conflicts for human resolution (keep manual / accept AI / mixed / reject). Prefer patches over full replacement; preserve unsupported native Elementor data; block destructive wipes. Suppress tokens + idempotency keys prevent webhook loops and duplicate sync events. Important manual edits become new immutable versions (`origin=elementor_sync`). Never claim universal bidirectional Elementor compatibility. n8n workflows `29`–`32`.
- **Status:** Accepted

### ADR-035 — Client portal (Phase 14)
- **Decision:** Separate premium MUI portal layout (`PortalShell`) — simpler than the agency dashboard. Client session resolves permanent `client_id` from memberships (never trust browser client IDs). Uploads (logos/images/videos/guidelines) and text submissions (testimonials/content/references) bind to that `client_id` and go through n8n → Drive without exposing credentials or unrestricted folder links. Feedback/revisions associate to a website version. Approvals/rejections require exact `website_version_id` + `content_hash`; `clients.client_can_publish` defaults false and still never grants final publish without agency workflow. Staging previews use time-limited opaque grants. Portal notifications exclude workflow logs/secrets. n8n workflows `33`–`37`.
- **Status:** Accepted

### ADR-036 — QA runner and publishing gates (Phase 15)
- **Decision:** Playwright QA runs in a dedicated `qa-runner` Docker environment; n8n workflows `38`–`42` coordinate QA, review, authorisation, publish, and post-publish verification. Next.js stores reports/screenshots and enforces lifecycle + publish gates (agency actor, client/website match, exact version ID + content hash, QA passed, client + agency approvals). Pre-publish backup is mandatory; only the approved immutable version is published; failed publishes mark `publishing_failed` and expose rollback from the pre-publish backup. QA target URLs are SSRF-checked (block private/localhost/internal) before browser fetch. Unapproved or hash-modified versions cannot publish.
- **Status:** Accepted
- **Pending live verification:** Playwright against real staging hosts; WP production publish + rollback round-trip.

### ADR-037 — Backups, monitoring, and recovery (Phase 16)
- **Decision:** n8n schedules/orchestrates backups (`43`–`46`) for website JSON, Elementor snapshots, WordPress DB/files/media, and Supabase DB using plan/hosting-supported mechanisms. Independent S3-compatible storage when configured; otherwise Drive `backups` with explicit `not_configured` — Drive version history alone is not complete DR. Manifests + SHA-256 integrity; retention auto-delete hard-gated on approved policy. Agency `/backups` and `/automations` dashboards expose status/size/type/timestamps, recovery requests/history, and sanitised workflow monitoring (no raw payloads). Bounded retries + failure alerts (`47`); integration health monitor (`48`) never fabricates healthy. RTO/RPO documented as targets in `docs/RECOVERY.md`; recovery not claimed verified until disposable restore succeeds (`restore_verified`).
- **Status:** Accepted
- **Pending live verification:** Disposable restore drill; S3 bucket (V-008); measured RTO/RPO.

### ADR-038 — Security testing and deployment artefacts (Phase 17)
- **Decision:** Phase 17 delivers security review, expanded n8n structural validation (`00`–`48`), functional acceptance checklist tests, deployment/installation/agency-admin docs, credential-binding guide, and a final acceptance report that classifies every requirement without marking untested integrations complete. Backup callbacks re-validate ownership; `restore_verified` cannot be set by untrusted callbacks alone; backup audit events required. Production deployment requires separate explicit authorisation — Phase 17 does not deploy.
- **Status:** Accepted

### ADR-040 — Authenticated table grants and role lookup
- **Date:** 2026-11-29
- **Decision:** RLS policies are not enough for the `authenticated` role; tables with RLS also need `SELECT/INSERT/UPDATE/DELETE` grants. Sign-in resolves `profiles.role` with the service role for the already verified auth user id, then redirects only to an in-app path that role may open. A missing or inactive profile stays on the sign-in form with an error instead of rendering the login screen at `/dashboard`.
- **Rationale:** Hosted Postgres returned `42501 permission denied for table profiles` to the signed-in user. Middleware treated that as “no role” and replaced the dashboard response with the login page.
- **Status:** Accepted

### ADR-039 — Token-efficient runtime AI (post–Phase 17)
- **Decision:** All runtime AI remains in n8n. Next.js builds a bounded `ai_context` (latest approved requirement summary, relevant transcript excerpts, brand guidelines, current website version slice, requested change, required component/page context) and never ships full client history to providers. Originals stay in Supabase/Drive. Deterministic tasks (DB queries, client ID, folder/file organisation, JSON validation, version numbering, approval/publish gates, backup scheduling) stay in code. Small revisions send page/component slices only. Client-scoped `ai_context_cache` keyed by content hash never crosses clients; cache hits must re-check `client_id`/`project_id` (row + payload). Unchanged transcript context fingerprints skip re-analysis. Configurable budgets (`ai_generation_limits`) enforce jobs/tokens/cost; `max_trigger_attempts` caps n8n HTTP trigger retries (clamped 1–10). Generation requires matching `client_id` on requirement rows. Only the selected provider is called unless an authorised user explicitly requests listed alternatives — never automatic multi-provider fanout. n8n `21` (+ stubs `17`–`19`) consume `ai_context` and reject client/project mismatches.
- **Status:** Accepted

### ADR-009 — Phase discipline
- **Decision:** Implement only the requested phase; do not auto-advance. Update `PROGRESS.md` when phases complete.
- **Status:** Accepted

### ADR-010 — Cursor rules layout (token-efficient)
- **Decision:** Single short `alwaysApply` rule; file-scoped rules for frontend/backend/n8n/WordPress/security. Full requirements only in `docs/`.
- **Status:** Accepted

### ADR-011 — Meeting transcripts
- **Decision:** Implement **manual transcript upload first**. Google Meet, Zoom, and Microsoft Teams automatic retrieval in a later integration phase, conditional on account permissions, subscription tiers, API availability, transcription settings, and participant consent. Do not block initial development on these APIs.

### ADR-040 — Provider meeting create + fetch enablement
- **Decision:** Dashboard **New meeting** may request real Zoom/Meet links and later auto-fetch transcripts **only through n8n** (`49`/`50` create; `09`/`10` fetch). Store `join_url`/`start_url`/`link_status`/`auto_fetch_status` on `meetings`. Keep create/fetch Code flags and `integration_settings` at `not_configured` until a disposable live test succeeds. Google Meet create requires Calendar/Meet OAuth — Drive OAuth alone is insufficient. Manual upload → Drive `meeting_transcripts` remains always available. See `docs/phases/MEETING_PROVIDER_ENABLEMENT.md`.
- **Status:** Accepted
- **Pending live verification:** Per-provider API capability for the agency accounts.

### ADR-041 — Provider transcript → client Drive + bounded auto poller
- **Decision:** On successful Meet/Zoom fetch callback, Next.js `ingestProviderTranscriptText` uploads the original into the client Drive folder `meeting_transcripts` via the existing `05` stream upload path (`streamUploadToN8nAsSystem`). No client → review queue only (never invent a Drive root). Post-meeting auto-fetch is a bounded poller (`POST /api/v1/internal/meetings/auto-fetch-transcripts` + n8n schedule `51`) that reuses the same fetch trigger as the dashboard **Fetch** button; manual Upload and create-link stay unchanged. Flip `*_TRANSCRIPTS_BOUND` only after disposable live retrieval + consent.
- **Status:** Accepted (live gate pending)

### ADR-042 — Master prompt reassessment; preserve repo architecture
- **Decision:** The 2026-12 master development prompt is assessed in `docs/MASTER_PROMPT_ASSESSMENT.md`. Existing ADRs, workflow numbering (`00`–`51`), `/api/v1` contracts, and website-JSON→Elementor path remain canonical. Do **not** re-implement Phase 1 foundation. The master prompt’s separate **design-concept → PNG preview → design approval → then code generation** stage is a recognised product gap vs current Generation Studio; adopting it requires explicit authorisation and a follow-on ADR (schema + renderer + portal Design Review + generation gate). Until then, keep requirement/version approvals and publish gates as implemented.
- **Status:** Accepted (superseded for design-concept scope by ADR-043)
- **Pending:** Stakeholder choice — continue meeting-provider live enablement, design-concept phase, restore drill, or other authorised work.

### ADR-043 — Google Meet → Claude design-concept PNG MVP
- **Decision:** Authorise a first product slice: **new Google Meet transcripts only** (not historical dashboard uploads) → Drive/Supabase → n8n Claude design concept → Playwright PNG previews → agency/portal Design Review with Yes/No. Claude returns HTML/CSS prototype (not native PNGs); `qa-runner` `/render-html` produces images. Workflow `52-design-concept-generation`. Approving locks the concept version and must not publish WordPress. Rejecting preserves the concept and records feedback. Do not auto-trigger this pipeline from existing/manual transcripts.
- **Status:** Superseded for intake source by ADR-044 (notes instead of paid transcripts)
- **Pending live verification:** Meet fetch bound+consent; Anthropic in n8n; renderer URL.

### ADR-044 — Meet notes (Drive “Google Meet”) single design-concept workflow
- **Decision:** Because Meet **transcripts** often require a paid/plan-enabled account, the MVP design-idea path uses **Google Meet notes** stored under a Drive folder named **`Google Meet`**. Deliver **one** importable n8n workflow (`53-meet-notes-design-concept`) that: after meeting end (schedule/grace or dashboard action) finds notes in that folder, exports text, runs Claude design-concept generation (stub until Anthropic live), produces preview PNGs/SVGs, and callbacks Next.js for Design Review Yes/No. Do not require chaining `09` + `52` for this slice. Do not claim live Claude/PNG until verified. Yes still does not publish WordPress.
- **Status:** Accepted (implementation in progress)
- **Pending live verification:** Drive folder access; notes Doc present after meeting; Anthropic; optional `/render-html`.

### ADR-045 — Parallel Design Review agents (Claude + ChatGPT + Gemini)
- **Decision:** Transcript → website design (`54` / AIWP 53) fans out **three** design concepts in parallel (Anthropic Claude, OpenAI ChatGPT, Google Gemini) for the same Drive transcript. Design Review already supports maximize / PNG / PDF / approve per concept. **Approving one** packages that concept and **supersedes** sibling ready/awaiting concepts for the same transcript/meeting. **Rejecting one** records feedback only and does **not** auto-rotate to the next provider (siblings remain selectable). AI calls stay in n8n only; keys via n8n env/credential manager (`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GEMINI_API_KEY`). Unique active row is `(drive_transcript_file_id, provider)`.
- **Status:** Accepted
- **Pending live verification:** Re-import `54`; apply migration `20261209040000`; OpenAI + Gemini keys in n8n; one transcript produces three Design Review rows.

### ADR-046 — Dashboard load performance (slim Design Review payloads)
- **Date:** 2026-12-15
- **Decision:** Design Review list API returns metadata-only rows; full HTML/preview/`design_spec` blobs load via `?ids=` for the visible batch only. Surgical stuck-revision recovery is non-blocking. Session/role lookups use React `cache` per request; MUI package imports are optimized; heavy Design Review / Data Grid views are dynamically imported.
- **Rationale:** Selecting `*` for up to 60 concepts (multi-MB HTML + base64 previews) made login→dashboard and Design Review navigation feel stuck; recovery could add up to 2.5s on every list call.
- **Status:** Accepted

### ADR-012 — n8n hosting
- **Decision:** Self-hosted n8n with Docker for development and recommended production. Persistent storage and secure configuration. Importable workflow JSON. Credential manager for external API keys.
- **Status:** Accepted

### ADR-013 — WordPress architecture
- **Decision:** Separate WordPress installations per client website. Multiple website projects per client. Staging and production environments. Custom integration plugin. Elementor Free first; Elementor Pro features conditional — never assume premium widgets.
- **Status:** Accepted

### ADR-014 — Backup storage and retention proposal
- **Decision:** Configurable S3-compatible object storage for independent backups. Google Drive remains primary client file store. Proposed retention: 30 daily + 12 monthly backups. **Do not activate automatic deletion until retention policy is approved.**
- **Status:** Accepted (retention activation pending approval)

### ADR-015 — Authentication and roles
- **Decision:** Supabase Auth with email verification. Primary roles: **Super Admin**, **Agency Staff**, **Client**. Granular permissions + RLS.
- **Client self-signup (updated):** Public `/register` creates a **pending signup request** (auth credentials held without an active profile). Agency admin/staff are notified in-app and must **Approve** or **Reject** on `/signup-requests`. Approval creates/links the `clients` row, activates a `client` profile + membership; rejection deletes the pending auth user. Agency invitation tokens (`/api/invitations`) remain available for staff-initiated invites, but are **not** required on the public signup form.
- **Status:** Accepted (signup verification path added 2026-12-07)

### ADR-016 — Admin and client dashboards
- **Decision:** Platform includes `/admin` (agency) and `/portal` (client). Super Admin manages all clients, projects, websites, files, transcripts, versions, approvals, workflows, AI usage, integrations, and backups. Agency Staff have permission-based access. Clients access only authorised records. Not a client-only platform.
- **Status:** Accepted

### ADR-017 — Website data storage
- **Decision:** Supabase JSONB for working website data and structured metadata. Object storage for large immutable snapshots, screenshots, and backup archives. SHA-256 content hashes with deterministic JSON serialisation. Preserve historical website versions.
- **Status:** Accepted

### ADR-018 — Quality assurance
- **Decision:** Playwright-based checks. Separate Docker-based QA runner. n8n coordinates QA execution. Do not run long browser testing jobs inside frontend request handlers.
- **Status:** Accepted

### ADR-019 — Notifications
- **Decision:** In-app notifications and email. Extensible architecture. No SMS, WhatsApp, or Slack unless explicitly requested.
- **Status:** Accepted

### ADR-020 — Repository layout
- **Decision:** npm; single repository; commit `package-lock.json`. Next.js App Router under `src/` (`app`, `components`, `features`, `lib`, `services`, `types`, `theme`, `config`). Separate dirs: `supabase/migrations`, `supabase/tests`, `n8n/workflows`, `n8n/docs`, `wordpress-plugin/`, `qa-runner/`, `tests/`, `docs/`.
- **Status:** Accepted (supersedes earlier `web/` bootstrap path)

### ADR-021 — SSRF and upload security
- **Decision:** SSRF protection; restrict outbound integration requests to approved destinations where applicable; block unauthorised private-network access; validate redirects and resolved addresses. Upload size limits, MIME validation, malware scanning, and quarantine; files unavailable for processing until security checks complete.
- **Status:** Accepted
- **Pending selection:** Concrete malware scanner product/integration.

---

## Pending live verification (account-specific)

These are decided in principle but remain **not_configured** until verified against the agency’s live accounts/licenses:

| ID | Topic | Notes |
|----|--------|--------|
| V-001 | Google Meet auto transcripts | Permissions, tier, API, consent |
| V-002 | Zoom auto transcripts | Same |
| V-003 | Microsoft Teams auto transcripts | Same |
| V-004 | Google Workspace Shared Drive + OAuth | Folder create/ACL on agency tenant |
| V-005 | Google service account option | Only if org config permits |
| V-006 | Elementor Free save hooks | PoC on target WP/Elementor versions |
| V-007 | Elementor Pro optional features | Headers/footers/forms when licensed |
| V-008 | S3-compatible backup bucket | Endpoint/credentials; retention not auto-deleting until approved |
| V-009 | Malware scanner | Product choice for quarantine pipeline |
| V-010 | n8n runtime import/exec | Import `00`/`01`/`02`, activate health-check, signed callback round-trip |
| V-011 | Drive two-client live test | Provision distinct parents for Client A/B; upload/list/download isolation |

---

## Decision log template (future)

```
### ADR-XXX — Title
- Date:
- Decision:
- Rationale:
- Alternatives considered:
- Status: Proposed | Accepted | Superseded
```
