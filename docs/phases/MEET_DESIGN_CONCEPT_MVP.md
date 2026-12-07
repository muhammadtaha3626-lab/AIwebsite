# Google Meet → Design Concept MVP

**Status:** In progress (authorised 2026-12-01)  
**ADR:** ADR-043

## Goal

1. Meeting happens on **Google Meet** (new meeting — not replaying old dashboard transcripts).
2. Transcript is fetched via n8n `09` → saved to Drive `meeting_transcripts` + Supabase.
3. On successful **Google Meet** ingest only, enqueue a **design concept** job.
4. Claude (via n8n) returns a **renderable HTML/CSS prototype** (Claude does not emit native PNGs).
5. Playwright (`qa-runner` `/render-html`) produces desktop + mobile PNGs.
6. Dashboard **Design Review** shows the image with **Yes** / **No**.

## Non-goals (this slice)

- Fathom / Zoom / Teams auto intake
- Regenerating from historical transcripts already in the dashboard
- WordPress / Elementor build (Yes only locks the concept; code gen is a later gate)
- Claiming live Claude or live Meet fetch until verified

## Flow

```text
Meet (live) → Fetch (09) → Drive + transcripts row
  → design_concepts row (generating)
  → n8n 52 design-concept
  → Claude HTML prototype (n8n)
  → qa-runner /render-html → PNGs
  → callback design.concept.ready
  → Design Review UI (Yes / No)
```

## Gates

| Gate | Condition |
|------|-----------|
| Meet transcript live | `GOOGLE_MEET_TRANSCRIPTS_BOUND` + consent + disposable fetch |
| Claude live | Anthropic credential in n8n; until then stub prototype clearly labelled |
| Renderer live | `RENDER_SERVICE_URL` / qa-runner; until then stub PNG placeholders |
| Yes | Locks concept; does **not** publish a website |
| No | Records rejection + optional feedback; keeps prior version |

## Surfaces

- Agency: `/design-review`
- Portal: `/portal/design-review`
