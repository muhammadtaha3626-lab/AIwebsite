# API Contracts

**Project:** AI-Powered Website Production Platform  
**Transport:** Next.js Route Handlers (primary app API) + signed webhooks to/from n8n and WordPress  
**Status:** Contract draft — implement per phase; all inputs validated with Zod

Conventions:

- Auth: Supabase session (Bearer/cookie) unless noted as webhook.
- IDs: path/body may include `clientId`; **server re-resolves ownership** — never trust alone.
- Errors: structured `{ error: { code, message } }`; no secret leakage.
- Idempotency: `Idempotency-Key` header on creates that must not duplicate (Drive folder, generation jobs, publishes).

Base path (planned): `/api/v1/...`

---

## 0. Signup verification

### `GET /api/v1/signup-requests`
Agency admin/staff. Query `status=pending|all` (default pending).

### `POST /api/v1/signup-requests/:requestId/approve`
Agency admin/staff. Optional body `{ clientId?, displayName? }`. Activates client profile + membership; creates client when needed.

### `POST /api/v1/signup-requests/:requestId/reject`
Agency admin/staff. Optional `{ reason? }`. Deletes pending auth user.

### `GET /api/v1/agency/notifications`
### `PATCH /api/v1/agency/notifications`
Agency in-app notifications (signup alerts). PATCH body `{ notificationId }`.

Public signup uses server action `registerSignupRequestAction` (no invitation token).

---

## 1. Clients (Phase 6)

### `GET /api/v1/clients`
Agency list with `q`, `status`, `provisioningStatus`, `page`, `pageSize`.

### `POST /api/v1/clients`
Create client. Email normalised (trim+lowercase); duplicates → `409 CONFLICT`.

**Body:** `{ email, displayName? }`  
**Response:** `{ id, email, displayName, status, provisioningStatus, googleDriveFolderId, provisioning }`  
**Side effects:** Enqueues n8n `client.registration` when n8n configured; otherwise `provisioningStatus=not_configured`. Idempotency key `client-registration:{clientId}`.

### `GET /api/v1/clients/:clientId`
Agency (RLS-scoped).

### `GET /api/v1/clients/:clientId/profile`
Profile bundle for tabs (projects, meetings, files, requirements, websites, versions, feedback, approvals, email history, activity).

### `PATCH /api/v1/clients/:clientId`
May update `email` / `displayName` / `status`. **Must not** change `id` or Drive folder ID. Email changes append `client_email_history`.

### `POST /api/v1/clients/:clientId/archive`
Sets `status=archived`.

### `GET /api/v1/clients/:clientId/email-history`
### `GET /api/v1/clients/:clientId/activity`

### `GET /api/v1/clients/:clientId/drive`
Returns `client_drive_folders` map + provision status.

### `POST /api/v1/clients/:clientId/drive/ensure`
Ensures permanent parent + standard subfolders via n8n (`drive.provision`). Idempotent (`drive-provision:{clientId}`) + DB lock. Returns **202**. Reuses existing parent ID; never identifies by folder name.

### `POST /api/v1/clients/:clientId/drive/reconcile`
Missing-folder / partial-failure repair via n8n (`drive.reconcile`).

### `GET /api/v1/clients/:clientId/files`
List files (search, folderKey, projectId, pagination).

### `POST /api/v1/clients/:clientId/files/upload`
Streams request body to n8n (no full-file buffer in Next.js). Metadata via `x-aiwp-*` headers.

### `POST /api/v1/clients/:clientId/files/manage`
Async list/metadata/download ops via n8n.

### `POST /api/v1/files/:fileId/download-grant`
Creates short-lived hashed download token (authorised; not a public Drive link).

### `GET /api/v1/files/:fileId/download?token=`
Streams file via n8n proxy — does not load entire file into Next.js memory.

---

## 2. Projects

### `POST /api/v1/clients/:clientId/projects`
`{ name }` → project under client.

### `GET /api/v1/clients/:clientId/projects`
List projects for client.

### `GET /api/v1/projects/:projectId`
Includes client ownership check.

---

## 3. Transcripts & meetings (Phase 8)

### `GET/POST /api/v1/meetings`
Agency meeting history / create. Fields include client, project, provider, external meeting ID, meeting date, participants, transcript + processing status, `join_url` / `link_status` / `auto_fetch_status`.

For `provider=zoom|google_meet`, create triggers n8n meeting-create workflows (`49`/`50`). Link creation stays `not_configured` until live-verified.

### `POST /api/v1/meetings/:id/create-link`
Retry Zoom/Meet join-link creation via n8n.

### `POST /api/v1/meetings/:id/fetch-transcript`
Request automatic transcript pull via workflows `09`/`10`. Remains blocked/`not_configured` until V-001/V-002 live verification.

### `POST /api/v1/transcripts/upload`
Manual upload (multipart or streamed body). Always available. Validates type/size/content; SHA-256 duplicate detection; originals preserved in Drive `meeting_transcripts` when client known; ambiguous → `manual_review_queue`.

### `GET /api/v1/transcripts` / `GET /api/v1/transcripts/:transcriptId`
List + metadata/preview + authorised download grant when Drive file exists.

### `GET /api/v1/manual-review` / `POST /api/v1/manual-review/:id/resolve`
Unassigned meeting/transcript assignment queue.

### `GET /api/v1/integrations/transcripts`
Availability — automatic providers report `not_configured` until live-verified.

### Webhook: `POST /api/v1/webhooks/transcripts/:provider`
Providers: `google_meet` | `zoom` | `teams`  
Signed HMAC; refuses automatic intake while integration is `not_configured`. Does not assume every meeting has a transcript; never matches clients by title alone.

---

## 4. Requirements

### `POST /api/v1/projects/:projectId/requirements/analyze`
Triggers n8n analysis job for new/updated context. Body may reference `transcriptIds`.

### `GET /api/v1/projects/:projectId/requirements`
List versions.

### `POST /api/v1/requirement-versions/:id/approve`
Human approval; creates approved state without rewriting prior snapshots incorrectly (status transition + optional successor rules).

### `POST /api/v1/manual-review/:id/resolve`
Resolve queue items (transcript linking, conflicts).

---

## 4b. Design concepts (Meet → PNG Yes/No)

### `GET /api/v1/design-concepts`
Agency: optional `clientId` filter. Portal: scoped to membership client.

- Default list (`?limit=`) returns **lightweight metadata** only (no `prototype_html`, preview data URLs, or `design_spec` blobs) so Design Review can paint quickly.
- Detail hydrate: `?ids=<uuid>,<uuid>` (max 12) returns **preview** payloads (HTML + images) for the visible batch. Omits `design_spec` / WordPress packs; drops base64 PNGs when HTML is present.

### `POST /api/v1/design-concepts/:conceptId/decide`
Body: `{ decision: "approved"|"rejected", contentHash, feedback? }`.  
Only `ready` / `awaiting_approval` concepts; hash must match. **Approve** locks the selected concept, supersedes sibling Claude/ChatGPT/Gemini concepts for the same transcript/meeting, and may trigger WordPress packaging — does **not** publish WordPress. **Reject** records feedback only (no auto next-provider regenerate; other parallel concepts remain selectable).

### `POST /api/v1/meetings/:meetingId/fetch-notes-design`
Agency only. Google Meet + assigned client required. Enqueues **one** n8n workflow `53` (Drive folder `Google Meet` notes → design concept → Design Review). Does not require paid Meet transcripts.

## 5. AI generation

### `POST /api/v1/projects/:projectId/generations`
```json
{
  "provider": "openai" | "gemini" | "anthropic",
  "model": "string",
  "requirementVersionId": "uuid",
  "mode": "new_design" | "revise_design" | "page" | "component",
  "instructions": "string?",
  "baseWebsiteVersionId": "uuid?",
  "targetPageId": "string?",
  "targetComponentId": "string?",
  "requestAlternatives": false,
  "alternativeProviders": [{ "provider": "gemini", "model": "string" }]
}
```
- Validates RBAC + provider policy.
- Creates `generation_jobs` with idempotency key.
- Builds **bounded** `ai_context` (approved requirement summary, transcript excerpts, brand, sliced website, requested change) — not full client history.
- Enforces configurable job/token/cost budgets; tracks estimated tokens; records provider token usage when returned.
- Calls **only the selected provider** unless `requestAlternatives=true` with an explicit `alternativeProviders` list (never auto-fanout to all three).
- Triggers n8n; **does not** call AI providers directly from Next.js.
- On provider failure: surface error; **no silent switch**.

### `GET /api/v1/generations/:jobId`
Status, token usage, result version id when complete.

---

## 6. Website versions

### `GET /api/v1/projects/:projectId/versions`
List metadata (not necessarily full JSON).

### `GET /api/v1/versions/:versionId`
Full authorised snapshot metadata + content as needed.

### `POST /api/v1/versions/:versionId/restore`
Creates **new** version from immutable snapshot → staging; asset checks; returns new `versionId`.

### `POST /api/v1/versions/:versionId/qa`
Enqueue automated QA (n8n/runners as designed).

---

## 7. Sync (WordPress / Elementor)

### Webhook: `POST /api/v1/webhooks/elementor/save`
Signed from WP plugin.

```json
{
  "siteId": "string",
  "projectId": "uuid",
  "baseVersionId": "uuid",
  "contentHash": "string",
  "components": [{ "id": "string", "type": "string", "data": {} }],
  "elementorData": {}
}
```

Server: verify signature, bind site→project→client, detect conflicts vs latest, never silent overwrite.

### `POST /api/v1/projects/:projectId/sync/apply-ai`
Internal/agency: apply AI revision only after fetching latest state; may return `conflict`.

---

## 8. Approvals and publish

### `POST /api/v1/versions/:versionId/approvals`
`{ scope, contentHash }` — hash must match stored version.

### `POST /api/v1/versions/:versionId/publish`
```json
{ "environment": "staging" | "production", "approvalId": "uuid", "contentHash": "string" }
```
Requires valid approval for exact version + hash; agency publish authority for production.

---

## 9. Client portal

Scoped to authenticated `client_user`:

- `POST /api/v1/portal/assets` — logos, images, videos, guidelines (type/size/name validation)
- `POST /api/v1/portal/testimonials`
- `POST /api/v1/portal/content`
- `POST /api/v1/portal/references`
- `GET /api/v1/portal/previews`
- `POST /api/v1/portal/feedback`
- `POST /api/v1/portal/revision-requests`
- `POST /api/v1/portal/approvals`
- `GET /api/v1/portal/versions/approved`

No access to agency settings, credentials, or workflow logs.

---

## 10. n8n ↔ app (Phase 5)

### `POST /api/workflows/trigger`
Agency-authenticated. Accepts a job asynchronously; returns **202** with `workflowRunId` / `correlationId`. Does **not** wait for AI or long-running work.

Body: `eventType`, `idempotencyKey`, optional `clientId` / `projectId` / `jobId` / `workflowPath`, `payload`.

### `POST /api/webhooks/n8n/callback`
Signed n8n → Next.js callback. Requires `x-aiwp-signature`, `x-aiwp-timestamp` (and uses correlation header). Verifies HMAC, timestamp skew, replay keys; updates `workflow_runs` / `workflow_events`.

Design Phase 1 (`design.concept.from_client_drive_transcript`): creates/updates `design_concepts` with Drive transcript metadata, PNG/SVG previews, `status=awaiting_approval`, and stores `n8n_resume_url` for Phase 2. Resolves client by email when `client_id` is absent.

### Outbound from app to n8n
Next.js posts the standard envelope to `N8N_BASE_URL/webhook/{path}` with the same HMAC headers. Retry capped by `N8N_MAX_TRIGGER_ATTEMPTS`; per-attempt timeout `N8N_TRIGGER_TIMEOUT_MS`.

---

## 11. Admin / health

- `GET /api/v1/health` — liveness; no secrets
- Integration status endpoints must reflect **real** connectivity checks, or return `not_configured` — never fake “connected”

---

## 12. Validation and security notes

- Zod schemas colocated per route/module.
- Webhooks: signature, timestamp skew window, nonce/idempotency store.
- File uploads: allowlist MIME/extensions, max size, sanitised filenames.
- AI outputs validated against website JSON schema before persistence or WP push.
- Prompt-injection content in transcripts/requirements must not elevate privileges or publish.
