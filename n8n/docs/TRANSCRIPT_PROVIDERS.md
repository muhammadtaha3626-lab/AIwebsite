# Transcript providers — limitations & consent (Phase 8)

Manual upload is **always available**. Automatic Google Meet / Zoom / Microsoft Teams retrieval stays **`not_configured`** and workflows remain **inactive** until live account permissions are verified.

## Consent

- Inform participants that meetings may be transcribed/recorded per organisation policy and applicable law.
- Do not enable automatic retrieval without confirming the agency’s consent process.
- Prefer verified participant emails for client matching; never infer client identity from meeting titles alone.

## Provider notes

| Provider | Auth (typical) | Limitations |
|----------|----------------|-------------|
| **Manual** | Agency session upload | Always on. Formats: txt, md, vtt, srt, docx, pdf (25MB). |
| **Google Meet** | Google Workspace OAuth / admin APIs | Transcripts only when Meet transcription/recording is enabled for that meeting; not every Meet produces a transcript. Requires verified Workspace permissions (V-001). |
| **Zoom** | Zoom OAuth + account with cloud recording / audio transcript | Plan-dependent; cloud recording must complete; transcript artifact may be delayed or absent (V-002). |
| **Microsoft Teams** | Microsoft Graph application/delegated permissions | Depends on Teams transcription policy and meeting organizer settings; not guaranteed per meeting (V-003). |

## Enabling automatic providers

1. Complete live permission verification for the agency tenant.
2. Bind credentials in n8n (never embed in workflow JSON).
3. Paste `N8N_WEBHOOK_HMAC_SECRET` into each workflow’s **Sign Callback** Code node (same pattern as `00-error-handler`). This n8n host blocks `$env` and Web Crypto in Code nodes — `$env.AIWP_HMAC_SECRET` / `crypto.subtle` will fail executions immediately.
4. In **Guard Not Configured**, flip the local `*_TRANSCRIPTS_BOUND` constant to `'true'` only after a successful live retrieval test (do not use `$env` for this flag on this host).
5. Set `integration_settings.status = configured` for the provider key **only after** that live test.
6. Keep provider API retrieval nodes inactive until the above is done.

## Matching & queue

- Match verified participant emails to `clients.email_normalized`.
- Ambiguous or unmatched meetings go to `manual_review_queue`.
- Duplicate transcripts detected via SHA-256 `content_hash` — originals are never overwritten.

## Workflows

| File | Path | Default |
|------|------|---------|
| `08-manual-transcript-intake.json` | `aiwp/manual-transcript-intake` | inactive |
| `09-google-meet-transcript.json` | `aiwp/google-meet-transcript` | inactive / blocked until configured |
| `10-zoom-transcript.json` | `aiwp/zoom-transcript` | inactive / blocked until configured |
| `11-teams-transcript.json` | `aiwp/teams-transcript` | inactive / blocked until configured |
| `12-transcript-normalisation.json` | `aiwp/transcript-normalisation` | inactive |
| `49-zoom-meeting-create.json` | `aiwp/zoom-meeting-create` | inactive / blocked until create live-verified |
| `50-google-meet-meeting-create.json` | `aiwp/google-meet-meeting-create` | inactive / blocked until Calendar OAuth + live-verified |

Dashboard create-link / fetch-transcript: see `docs/phases/MEETING_PROVIDER_ENABLEMENT.md`.
