# Progress

**Project:** AI-Powered Website Production Platform  
**Last updated:** 2026-12-09

---

## Current phase

**ADR-045 — Parallel Design Review (Claude + ChatGPT + Gemini)** — transcript design workflow fans out three agent concepts; Design Review maximize/download/approve one; siblings superseded on approve. Prior: Design Review loader UX; portal/admin nav trim; Meet notes → design (ADR-044 / `53`).

---

## Completed features (this slice)

- n8n `54` fan-out to Anthropic / OpenAI / Gemini design runs (one webhook → three child executions)
- Multi-provider HTML prototype generation in n8n (keys via env; stub when missing)
- App callback creates distinct concepts per `(transcript, provider)`
- Approve supersedes sibling concepts; reject no longer auto-rotates providers
- Design Review copy + loader; migration for unique index per provider
- ADR-045 recorded

## Files created

- `n8n/scripts/patch-parallel-design-providers.mjs`
- `supabase/migrations/20261209040000_design_concepts_parallel_providers.sql`

## Files modified

- `n8n/workflows/54-transcript-to-website-design.json`
- `src/services/design/designConceptService.ts`
- `src/features/design/DesignReviewView.tsx`
- `src/app/api/v1/design-concepts/[conceptId]/decide/route.ts`
- `scripts/validate-n8n-workflows.mjs`
- `docs/{PROGRESS,DECISIONS,N8N_WORKFLOWS,API_CONTRACTS}.md`

## Tests executed

- `npm run n8n:validate`
- `npx tsc --noEmit`
- `npx vitest run src/services/design/designConceptService.test.ts src/lib/design/providerRotation.test.ts`

## Test results

- n8n validate — pass (00–54)
- tsc — pass
- designConceptService + providerRotation tests — pass

## Remaining issues

- Apply migration `20261209040000` on Supabase
- Re-import/activate updated `54` in live n8n
- Set `OPENAI_API_KEY` + `GEMINI_API_KEY` (+ existing Anthropic) in n8n
- Ensure `n8nBaseUrl` / `WEBHOOK_URL` is set so fan-out can call itself
- Meet-notes workflow `53` still single-provider (transcript path is the parallel slice)

## Required credentials

- Anthropic + OpenAI + Gemini API keys in n8n
- Google Drive OAuth; HMAC; renderer optional

## Next

Import patched `54`, apply migration, run one transcript → confirm three Design Review rows → approve one.
