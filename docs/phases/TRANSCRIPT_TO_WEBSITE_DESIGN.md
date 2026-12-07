# Phase 1: Transcript → Website Design (AIWP 53)

**Status:** Implemented (n8n + AIwebsite Design Review ingest)  
**Dashboard:** Reuse `D:\Projects\AIwebsite` Design Review (`/design-review`)

## Flow

```text
AIWP 52 Meet Transcript to Drive
  → transcript saved under client 01_Meeting_Transcripts
  → HTTP POST /webhook/aiwp/transcript-to-website-design
AIWP 53 - Transcript to Website Design
  → Identify client (email + Drive folder IDs)
  → Export/download transcript text (Google Doc or notes/txt)
  → Load brand/logos/testimonials/images/content file lists (same client only)
  → Claude requirements analysis (n8n → Anthropic)
  → Claude HTML/CSS visual prototype (not production code)
  → qa-runner POST /render-html → PNG (or stub SVG)
  → Save 08_Website_Generations/Design_V00N/{website-design.png,design-specification.json,prototype.html}
  → HMAC callback → AIwebsite /api/webhooks/n8n/callback
       event_type: design.concept.from_client_drive_transcript
  → Design Review shows image + Yes / No (status awaiting_approval)
  → n8n Wait (webhook resume URL stored on the concept) — status Awaiting Approval
```

## Webhook payload (AIWP 52 → 53)

| Field | Required |
| --- | --- |
| `clientEmail` | yes |
| `clientFolderId` | yes |
| `transcriptFileId` | yes |
| `transcriptFileName` | yes |
| `meetingId` | if available |
| `projectId` | if available |
| `clientId` | if available |
| `generationsFolderId` | yes (existing `08_Website_Generations`) |
| `brandFolderId` / `logosFolderId` / `testimonialsFolderId` / `imagesFolderId` / `contentFolderId` | optional |

Do **not** create new client folders in AIWP 53.

## Import / activate

1. On the **AIwebsite** Supabase project, run migration `supabase/migrations/20261201210000_design_concepts_transcript_drive.sql`.
2. Import `n8n/workflows/AIWP-53-transcript-to-website-design.json` (same workflow is mirrored as AIwebsite `n8n/workflows/54-transcript-to-website-design.json` — activate only one copy).
3. Attach Google Drive OAuth; paste HMAC secret into **Sign Callback Next.js**.
4. Set env/vars so AIWP 53 can reach the dashboard DB + renderer:
   - `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` → **AIwebsite** project (for dedupe against `design_concepts`)
   - `APP_BASE_URL` / `NEXT_PUBLIC_APP_URL`
   - `ANTHROPIC_API_KEY`
   - `RENDER_SERVICE_URL` / `RENDER_SERVICE_SECRET` (qa-runner)
5. Re-import/update AIWP 52 so **Trigger AIWP 53 Design Workflow** runs after **Success Summary**.
6. Activate both workflows.

## Dashboard behaviour (Phase 1)

- Callback creates/updates a `design_concepts` row with `source = client_drive_transcript` and `status = awaiting_approval`.
- Stores Drive IDs, design version label, preview data URLs, and `n8n_resume_url` (service-role only).
- Resolves/creates the dashboard client by **email** (does not trust AIWP 52 client UUIDs from a different DB).
- Yes / No buttons update dashboard approval status only. **They do not resume the n8n Wait node** (Phase 2).

## Phase 1 non-goals

- Approval/rejection resume processing (Wait resume is prepared only)
- Design regeneration after rejection
- Production HTML/CSS/JS
- WordPress / Elementor / publishing
