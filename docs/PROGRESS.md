# Progress

**Project:** AI-Powered Website Production Platform  
**Last updated:** 2026-12-15

---

## Current phase

**ADR-046 — Dashboard load performance** — slim Design Review list payloads (with schema fallbacks after live “Failed to list” regression), deferred preview hydrate, non-blocking recovery, request-scoped session cache, MUI/Data Grid code-splitting. Prior: ADR-045 Parallel Design Review.

---

## Completed features (this slice)

- Design concepts list omits HTML / preview data URLs / `design_spec`; details via `?ids=`
- Design Review two-phase load (metadata → visible previews); preview hydrate skips `design_spec` and drops base64 PNGs when HTML exists
- Empty agent boxes no longer spin forever when that provider was not in the run; poll only the visible generating batch
- Stuck surgical recovery no longer blocks list (was up to 2.5s)
- `getSessionUser` / `loadAccessProfile` request-scoped with React `cache`
- Dynamic import for Design Review + dashboard Data Grid; deferred shell notifications
- `optimizePackageImports` for MUI; lazy `html2canvas` on export only
- ADR-046 + API contract update

## Files created

- (none new packages)

## Files modified

- `src/services/design/designConceptService.ts`
- `src/app/api/v1/design-concepts/route.ts`
- `src/features/design/DesignReviewView.tsx`
- `src/features/design/designShareDownloads.ts`
- `src/lib/auth/session.ts`
- `src/lib/auth/accessProfile.ts`
- `src/app/(agency)/design-review/page.tsx`
- `src/app/portal/design-review/page.tsx`
- `src/app/(agency)/dashboard/page.tsx`
- `src/components/shell/ShellActions.tsx`
- `next.config.ts`
- `docs/{PROGRESS,DECISIONS,API_CONTRACTS}.md`

## Tests executed

- `npx tsc --noEmit`
- `npx vitest run src/services/design/designConceptService.test.ts src/lib/design/providerRotation.test.ts src/features/auth/SlidingAuthScreen.test.tsx`

## Test results

- tsc — pass
- vitest (designConceptService + providerRotation + SlidingAuthScreen) — pass

## Remaining issues

- Apply migration `20261209040000` on Supabase (from ADR-045)
- Re-import/activate updated `54` in live n8n
- Live feel-check: login → dashboard → Design Review after deploy

## Next

Confirm Design Review paints metadata quickly then fills visible previews; watch network for slim list + small `ids` detail calls.
