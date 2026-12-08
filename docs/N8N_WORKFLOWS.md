# n8n Workflows

**Hosting:** Self-hosted n8n Docker (**target 1.72.x**)  
**Artefacts:** `n8n/workflows/*.json`  
**Status:** Workflows `00`–`53` authored; structural validation via `npm run n8n:validate`. Runtime import/execution pending live n8n + credential binding (`n8n/docs/CREDENTIAL_BINDING.md`).

## Foundation workflows (Phase 5)

| File | Webhook / trigger | Inputs | Outputs | Dependencies |
|------|-------------------|--------|---------|--------------|
| `00-error-handler.json` | Error Trigger | n8n error payload | Signed callback to Next.js | Next.js `/api/webhooks/n8n/callback`, HMAC env |
| `01-workflow-dispatcher.json` | `POST /webhook/aiwp/dispatcher` | Standard envelope | Immediate accept response + async callback | Envelope schema 1.0.0, callback URL/HMAC |
| `02-health-check.json` | `POST /webhook/aiwp/health-check` | Envelope (or subset) | `{ status: ok, ... }` | None |
| `03-client-registration.json` | `POST /webhook/aiwp/client-registration` | Envelope `event_type=client.registration` + `client_id` | Accept + callback `provisioning=ready`, Drive `not_configured` | Next.js callback, unique client insert, idempotency `client-registration:{id}` |
| `04-google-drive-provisioning.json` | `POST /webhook/aiwp/google-drive-provisioning` | `drive.provision` + required folder keys | Parent + subfolder IDs callback | Google creds, Shared Drive, appProperties |
| `05-google-drive-file-upload.json` | `POST /webhook/aiwp/google-drive-file-upload` | Stream + `x-aiwp-meta` | Upload callback with `drive_file_id` | Provisioned folder IDs |
| `06-google-drive-file-management.json` | `POST /webhook/aiwp/google-drive-file-management` | list/metadata/download | Manage callback / media stream | Private ACLs only |
| `07-google-drive-reconciliation.json` | `POST /webhook/aiwp/google-drive-reconciliation` | `drive.reconcile` + appProperties query | Repair folder map / partial failures | Search by `aiwp_client_id` |
| `08-manual-transcript-intake.json` | `POST /webhook/aiwp/manual-transcript-intake` | `transcript.manual_intake` | Intake callback | Drive upload when client known |
| `09-google-meet-transcript.json` | `POST /webhook/aiwp/google-meet-transcript` | `transcript.provider.google_meet` | Drive Doc search/export wired; `GOOGLE_MEET_TRANSCRIPTS_BOUND=false` until live+consent | V-001; Next.js ingest → Drive `meeting_transcripts` |
| `10-zoom-transcript.json` | `POST /webhook/aiwp/zoom-transcript` | `transcript.provider.zoom` | Cloud recording TRANSCRIPT/VTT download wired; `ZOOM_TRANSCRIPTS_BOUND=false` until live+consent | V-002; Next.js ingest → Drive `meeting_transcripts` |
| `11-teams-transcript.json` | `POST /webhook/aiwp/teams-transcript` | `transcript.provider.teams` | Blocked until configured | V-003 |
| `51-meeting-transcript-auto-fetch.json` | Schedule every 15m | Calls Next.js `/api/v1/internal/meetings/auto-fetch-transcripts` | Inactive until `AIWP_CRON_SECRET` + live `09`/`10` | Bounded poller; Fetch button remains retry |
| `52-design-concept-generation.json` | `POST /webhook/aiwp/design-concept-generation` | `design.concept.generate` | Legacy/transcript-oriented design stub | Prefer **`53`** for Meet notes MVP |
| `53-meet-notes-design-concept.json` | Schedule 15m + `POST /webhook/aiwp/meet-notes-design-concept` | `design.concept.from_meet_notes` → `design.concept.ready` | **ONE flow:** Drive folder `Google Meet` notes → design preview → dashboard | Drive OAuth; paste HMAC + cron secret; Claude stub until live |
| `54-transcript-to-website-design.json` | `POST /webhook/aiwp/transcript-to-website-design` | `design.concept.from_client_drive_transcript` | AIWP 52 transcript → fan-out Claude + ChatGPT + Gemini prototypes → PNG → Design Review → Wait | Re-import after ADR-045; needs Anthropic + OpenAI + Gemini keys; activate only one copy |
| `12-transcript-normalisation.json` | `POST /webhook/aiwp/transcript-normalisation` | `transcript.normalise` | Extracted text refs; originals preserved | Formats txt/md/vtt/srt/docx/pdf |
| `13-ai-requirement-analysis.json` | `POST /webhook/aiwp/ai-requirement-analysis` | `requirements.analyze` | Structured requirements callback | AI creds in n8n |
| `14-requirement-change-detection.json` | `POST /webhook/aiwp/requirement-change-detection` | `requirements.change_detection` | Change audit callback | 13 |
| `15-requirement-approval.json` | `POST /webhook/aiwp/requirement-approval` | `requirements.approval` | Approval audit callback | Human decision in Next.js |
| `16-ai-provider-router.json` | `POST /webhook/aiwp/ai-provider-router` | provider route | Target provider webhook path | No Cursor; no failover |
| `17-openai-generation.json` | `POST /webhook/aiwp/openai-generation` | OpenAI generate | Shared website JSON + usage | OpenAI cred in n8n |
| `18-gemini-generation.json` | `POST /webhook/aiwp/gemini-generation` | Gemini generate | Shared website JSON + usage | Gemini cred in n8n |
| `19-claude-generation.json` | `POST /webhook/aiwp/claude-generation` | Claude generate | Shared website JSON + usage | Anthropic cred in n8n |
| `20-website-json-validation.json` | `POST /webhook/aiwp/website-json-validation` | website validate | ok / errors / retry | Schema 1.0.0 |
| `21-website-generation-orchestrator.json` | `POST /webhook/aiwp/website-generation-orchestrator` | `website.generate` | Validated contract callback | 16–20 |
| `22-wordpress-website-generation.json` | `POST /webhook/aiwp/wordpress-website-generation` | `wordpress.website_generate` | Draft Elementor pages via WP plugin | Staging WP + HMAC |
| `23-wordpress-page-update.json` | `POST /webhook/aiwp/wordpress-page-update` | `wordpress.page_update` | Draft page revision | Client/project identity |
| `24-wordpress-asset-sync.json` | `POST /webhook/aiwp/wordpress-asset-sync` | `wordpress.asset_sync` | Media sideload map | http(s) only |
| `25-wordpress-preview-generation.json` | `POST /webhook/aiwp/wordpress-preview-generation` | `wordpress.preview` | Preview / Elementor URLs | Draft only |
| `26-website-snapshot.json` | `POST /webhook/aiwp/website-snapshot` | `website.snapshot` | Immutable Drive snapshot file | Never overwrite prior |
| `27-version-restoration.json` | `POST /webhook/aiwp/version-restoration` | `website.version_restore` | Staging restore from saved data | No AI regeneration |
| `28-version-integrity-check.json` | `POST /webhook/aiwp/version-integrity-check` | `website.version_integrity` | Checksum verification | Read-only |
| `29-elementor-change-capture.json` | `POST /webhook/aiwp/elementor-change-capture` | `website.elementor_change` | Supported Elementor save sync | Loop/idempotency guarded |
| `30-ai-website-revision.json` | `POST /webhook/aiwp/ai-website-revision` | `website.ai_revision` | AI revision after OCC | Component patches |
| `31-website-conflict-detection.json` | `POST /webhook/aiwp/website-conflict-detection` | `website.conflict_detection` | Conflict queue notify | Human review |
| `32-website-sync-orchestrator.json` | `POST /webhook/aiwp/website-sync-orchestrator` | `website.sync_orchestrate` | AI↔Elementor orchestration | Suppress loops |
| `33-client-asset-submission.json` | `POST /webhook/aiwp/client-asset-submission` | `portal.asset_submission` | Client brand/content upload | Bound to client_id; no Drive secrets |
| `34-client-feedback.json` | `POST /webhook/aiwp/client-feedback` | `portal.feedback` | Version-scoped feedback | Related record only |
| `35-client-revision-request.json` | `POST /webhook/aiwp/client-revision-request` | `portal.revision_request` | Client revision queue | Agency notified |
| `36-client-approval.json` | `POST /webhook/aiwp/client-approval` | `portal.approval` | Exact version + hash | No final publish |
| `37-client-notification.json` | `POST /webhook/aiwp/client-notification` | `portal.notification` | Client inbox notify | No secrets/logs |
| `38-website-qa.json` | `POST /webhook/aiwp/website-qa` | `website.qa` | Playwright QA report + screenshots | Dedicated qa-runner; SSRF-safe URLs |
| `39-website-review.json` | `POST /webhook/aiwp/website-review` | `website.review` | Lifecycle → agency/client review | After QA pass/fail |
| `40-publishing-authorisation.json` | `POST /webhook/aiwp/publishing-authorisation` | `website.publishing_authorisation` | Agency authorisation audit | Exact version + hash |
| `41-website-publishing.json` | `POST /webhook/aiwp/website-publishing` | `website.publish` | Pre-backup + publish approved state | Gates in Next.js; rollback on fail |
| `42-post-publishing-verification.json` | `POST /webhook/aiwp/post-publishing-verification` | `website.post_publish_verify` | Live site verification callback | After successful publish |
| `43-scheduled-website-backup.json` | Schedule + `POST /webhook/aiwp/scheduled-website-backup` | `backup.website` | Website JSON / Elementor / WP / media backup | Independent S3 when configured; no auto-delete |
| `44-database-backup.json` | Schedule + `POST /webhook/aiwp/database-backup` | `backup.database` | Supabase (+ WP DB) via plan-supported mechanisms | Restore unverified until drill |
| `45-backup-integrity-verification.json` | `POST /webhook/aiwp/backup-integrity-verification` | `backup.integrity` | Manifest + checksum verify | SHA-256 |
| `46-backup-recovery.json` | `POST /webhook/aiwp/backup-recovery` | `backup.recovery` | Recovery request execution | `restore_verified` false until disposable success |
| `47-workflow-failure-notification.json` | `POST /webhook/aiwp/workflow-failure-notification` | `workflow.failure_notification` | Sanitised failure alert | No raw payloads |
| `48-integration-health-monitor.json` | Schedule + `POST /webhook/aiwp/integration-health-monitor` | `integration.health_monitor` | Integration health samples | Stay `not_configured` until live-verified |
| `49-zoom-meeting-create.json` | `POST /webhook/aiwp/zoom-meeting-create` | `meeting.create.zoom` | Zoom `join_url` / `start_url` callback | Zoom OAuth; gated by `ZOOM_MEETING_CREATE_BOUND` |
| `50-google-meet-meeting-create.json` | `POST /webhook/aiwp/google-meet-meeting-create` | `meeting.create.google_meet` | Meet join link callback | Calendar/Meet OAuth (not Drive-only); gated |

All exported with `"active": false`. Provider workflows **stay disabled** until configured.  
Meeting enablement: [`docs/phases/MEETING_PROVIDER_ENABLEMENT.md`](./phases/MEETING_PROVIDER_ENABLEMENT.md).  
Credentials: [`n8n/docs/GOOGLE_DRIVE_CREDENTIALS.md`](../n8n/docs/GOOGLE_DRIVE_CREDENTIALS.md), [`n8n/docs/TRANSCRIPT_PROVIDERS.md`](../n8n/docs/TRANSCRIPT_PROVIDERS.md)  
AI keys: OpenAI / Gemini / Anthropic in n8n credential manager only — never in Next.js; stubs are not live integrations.  
WordPress: `AIWP_WP_HMAC_SECRET` on WP + n8n; never expose to the browser.

## Node types used

- `n8n-nodes-base.errorTrigger` `typeVersion` 1
- `n8n-nodes-base.webhook` `typeVersion` 2
- `n8n-nodes-base.respondToWebhook` `typeVersion` 1.1
- `n8n-nodes-base.code` `typeVersion` 2
- `n8n-nodes-base.httpRequest` `typeVersion` 4.2
- `n8n-nodes-base.stickyNote` `typeVersion` 1

## Later business workflows

Catalogue through `48` is authored for Phases 5–16. Further production hardening workflows reuse the Phase 5 envelope + callback contracts.

## Cross-cutting rules

1. Signed webhooks + timestamp + replay + idempotency
2. Re-validate client ownership in Next.js/Supabase — never trust unauthenticated payload IDs alone for authz
3. AI credentials only in n8n credential manager
4. No silent AI provider failover
5. Persist execution status in Supabase `workflow_runs` / `workflow_events`
