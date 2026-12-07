# Meeting provider enablement (Zoom / Google Meet)

**Status:** Phase A live (Meet create verified). Phase B/C + auto-poller wired in repo; fetch flags still gated until live+consent.  
**Started:** 2026-11-30  
**Depends on:** Phase 8 transcripts, live Zoom OAuth in n8n, Drive `meeting_transcripts`

## Goal

From the agency dashboard **New meeting** button:

1. Create a **real** Zoom or Google Meet link (via n8n only).
2. After the meeting, **auto-fetch** the transcript (when the provider produced one), with **Fetch** as retry.
3. Store the original immutably in Drive `meeting_transcripts` + Supabase metadata (**client required** for Drive).

## Non-goals

- Teams create/fetch (V-003) — out of this phase.
- Fabricating `configured` / `live_verified` before a disposable live test.
- Calling Zoom/Meet APIs from Next.js (credentials stay in n8n).
- Matching clients by meeting title.

## Consent

Agency must confirm participants are informed that meetings may be recorded/transcribed before enabling auto-fetch (`ZOOM_TRANSCRIPTS_BOUND` / `GOOGLE_MEET_TRANSCRIPTS_BOUND`).

## Phases

| Slice | Deliverable | Gate |
|-------|-------------|------|
| **A — Create link** | Workflows `49` Zoom create, `50` Meet create; DB `join_url` / `start_url`; UI shows link after callback | Zoom: OAuth scopes + live create. Meet: Calendar/Meet OAuth (not Drive-only). |
| **B — Fetch transcript** | Wire retrieval into `09`/`10`; dashboard **Fetch transcript** + schedule `51` | Cloud recording / Meet transcription on; consent; live artifact retrieved once. **Repo:** `09` Drive Doc search/export; `10` Zoom recording TRANSCRIPT/VTT; both `*_TRANSCRIPTS_BOUND=false`. Manual Upload fallback remains. |
| **C — Drive save** | Fetched bytes → existing Drive upload (`meeting_transcripts`) via `ingestProviderTranscriptText` → `streamUploadToN8nAsSystem` / `05` | Client assigned; Drive map `ready`. Unassigned → review queue only. |

## Workflows

| File | Path | Event |
|------|------|-------|
| `49-zoom-meeting-create.json` | `aiwp/zoom-meeting-create` | `meeting.create.zoom` — Zoom API create; needs `meeting:write:meeting` scopes |
| `50-google-meet-meeting-create.json` | `aiwp/google-meet-meeting-create` | Calendar `events.insert` + Meet `conferenceData`; needs n8n **Google Calendar OAuth2** (not Drive) |
| `09` / `10` (existing) | transcript paths | `transcript.provider.*` — still blocked until B live-verified |

Local Code flags (host blocks `$env`):

- `ZOOM_MEETING_CREATE_BOUND` / `GOOGLE_MEET_MEETING_CREATE_BOUND`
- `ZOOM_TRANSCRIPTS_BOUND` / `GOOGLE_MEET_TRANSCRIPTS_BOUND`

Flip to `'true'` only after a successful live run on this n8n host.

## App surfaces

- `POST /api/v1/meetings` — creates row; for Zoom/Meet triggers create-link workflow.
- `POST /api/v1/meetings/:id/create-link` — retry provider link creation.
- `POST /api/v1/meetings/:id/fetch-transcript` — triggers `09`/`10` (returns `not_configured` until B).
- Meetings UI — join/start URLs + Fetch transcript action; never pretends auto-fetch works while blocked.

## Live verification checklist

1. Zoom OAuth app has meeting create + recording/transcript scopes as needed.
2. Disposable Zoom meeting created from dashboard → `join_url` stored.
3. Meeting held with cloud recording/transcript enabled → Fetch returns file → Drive `meeting_transcripts`.
4. Google Meet: bind Calendar/Meet OAuth (not Drive-only) → same create + fetch path.
5. Only then set `integration_settings` to `configured` and flip bound flags.
