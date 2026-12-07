# Progress

**Project:** AI-Powered Website Production Platform  
**Last updated:** 2026-12-07

---

## Current phase

**Portal/admin nav trim + Design Review UX** — portal sidebar kept to Overview / Assets / Design Review; agency sidebar already trimmed; Design Review has fullscreen + PDF/PNG share + AI agent callout + theme-aware chrome. Prior: client signup verification (ADR-015); Meet notes → design (ADR-044 / `53`).

---

## Completed features (this slice)

- ADR-044 + phase doc for notes-based path
- One n8n workflow `53-meet-notes-design-concept` (schedule + webhook + Drive notes + design callback)
- App: `enqueueDesignConceptFromMeetNotes`, `POST .../fetch-notes-design`
- Meetings UI: **Fetch notes & design** for Google Meet
- Auto-poller: Google Meet rows use notes→design (Zoom still transcript path)
- Stopped enqueuing design concepts from paid transcript ingest
- Migration allows `source=google_meet_notes`

## Files created

- `docs/phases/MEET_NOTES_DESIGN_CONCEPT.md`
- `supabase/migrations/20261201020000_design_concepts_meet_notes.sql`
- `n8n/workflows/53-meet-notes-design-concept.json`
- `n8n/scripts/generate-meet-notes-design-workflow.mjs`
- `src/app/api/v1/meetings/[meetingId]/fetch-notes-design/route.ts`

## Files modified

- `docs/{PROGRESS,DECISIONS,N8N_WORKFLOWS,API_CONTRACTS}.md`
- `src/services/design/designConceptService.ts`
- `src/services/transcripts/{meetingService,autoFetchService}.ts`
- `src/features/meetings/MeetingsManagerView.tsx`
- `src/lib/n8n/config.ts`, `src/types/database.ts`
- `src/services/n8n/n8nIntegrationService.ts`
- `scripts/validate-n8n-workflows.mjs`

## Tests executed

- `npm run n8n:validate`
- `npx vitest run src/services/design/designConceptService.test.ts`
- `npx tsc --noEmit`

## Test results

- n8n validate — pass (00–53)
- designConceptService tests — pass
- tsc — pass (exit 0)

## Remaining issues

- Apply migrations `20261201010000` + `20261201020000` on Supabase
- Import **`53`** only for this MVP; paste HMAC + `AIWP_CRON_SECRET`; bind Drive OAuth
- Ensure Meet notes actually land in Drive folder named exactly `Google Meet`
- Claude still stub until Anthropic wired in Assemble node
- Yes still does not publish websites

## Required credentials

- Google Drive OAuth (folder + Doc export)
- `N8N_WEBHOOK_HMAC_SECRET` + `AIWP_CRON_SECRET`
- Anthropic later for live Claude

## Next

Import/activate `53`, run one Meet with notes → **Fetch notes & design** → open **Design Review**. Explain later product steps when ready.
