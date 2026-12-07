# Google Meet Notes → Design Concept (single workflow)

**Status:** In progress (authorised 2026-12-01)  
**ADR:** ADR-044

## Why

Paid Meet **transcripts** are often unavailable. Agency Meet **notes** (Gemini / Meet notes Docs) land in a Drive folder named **`Google Meet`**. Use those notes instead.

## One workflow

Import **`53-meet-notes-design-concept.json`** only for this MVP slice.

```text
Meeting ended (grace) / dashboard “Fetch notes & design”
  → n8n 53
  → Find Drive folder "Google Meet"
  → Find matching notes Doc → export text
  → Claude design prototype (via n8n; stub until credential live)
  → PNG/SVG preview
  → Callback → Design Review Yes/No
```

Do **not** chain separate transcript (`09`) + design (`52`) workflows for this path.

## Setup in n8n

1. Import `53`.
2. Bind **Google Drive OAuth** on Drive HTTP nodes (same cred as other Drive workflows).
3. Paste `N8N_WEBHOOK_HMAC_SECRET` into **Sign Callback**.
4. Confirm callback URL / `appBase` / cron secret on schedule branch.
5. Activate after one manual “Fetch notes & design” succeeds.

## Non-goals

- Paid Meet audio transcript APIs
- WordPress publish from Yes
- Fathom / Zoom notes in this slice
