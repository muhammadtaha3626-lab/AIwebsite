# Security review (Phase 17)

**Date:** 2026-11-26  
**Scope:** Full application through Phase 16 + Phase 17 hardening  
**Status:** Review complete. Production deploy **not authorised** by this document.

Reviewed against `PROJECT_REQUIREMENTS.md` and `SECURITY.md`.

## Control matrix

| Area | Status | Notes |
|------|--------|-------|
| Supabase RLS | Implemented | Helpers + policies; isolation SQL extended for Phase 16 tables |
| Client isolation | Implemented / tested (unit + SQL harness) | Live JWT RLS drill still manual |
| Authentication | Implemented | Supabase Auth + invitations |
| Role-based authorisation | Implemented | Agency/portal guards; admin required for backup schedules |
| Server-side credentials | Implemented | `server-only`; AI keys only in n8n |
| Webhook signatures | Implemented (Next.js callbacks) | HMAC + skew |
| Replay protection | Implemented | `webhook_replay_keys` |
| Idempotency | Implemented | Drive, generation, publish, backup keys |
| Input validation | Implemented | Zod on APIs |
| File upload security | Partial | MIME/size/path; malware scanner **not_configured** |
| SQL injection | Mitigated | Parameterised Supabase client |
| XSS | Mitigated | React defaults; no `dangerouslySetInnerHTML` in `src/` |
| CSRF | Partial | Cookie + SameSite; no extra CSRF tokens |
| SSRF | Implemented | QA/publish URL policy + unit tests |
| Prompt injection | Partial | Schema/registry gates; cannot grant publish |
| WordPress endpoint security | Implemented | HMAC + site identity (live verify pending) |
| Backup access | Implemented | Agency RLS; retention delete gated |
| Audit logs | Implemented | Extended for backup start/verify/recovery |

## Findings addressed in Phase 17

- Backup callback ownership re-validation (`client_id` / `project_id` / backup binding).
- `restore_verified` no longer accepted from untrusted callback alone.
- Backup audit events for start / verify / recovery request.
- Agency admin required for schedule mutations (API + service).
- Isolation SQL includes backup/monitoring tables.
- n8n structural validation covers **all** workflows `00`–`48`.

## Open risks (do not mark complete)

| Severity | Item |
|----------|------|
| High | n8n inbound webhooks lack HMAC verification — isolate n8n network |
| High | Malware scan/quarantine not enforced before processing uploads |
| Medium | Disposable backup restore drill not yet executed |
| Medium | Live RLS JWT dual-client CI not automated |
| Low | SVG upload MIME allowed — sanitize if ever rendered inline |

See also security-review agent output and `docs/ACCEPTANCE_REPORT.md`.
