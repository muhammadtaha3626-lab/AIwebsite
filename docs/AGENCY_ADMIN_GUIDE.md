# Agency administrator guide

## Roles

| Role | Access |
|------|--------|
| Agency admin | Full agency surface; invitations for admins; backup schedules; production recovery |
| Agency staff | Client/project work; no client access to other tenants |
| Client | `/portal` only — never automations, backups, AI studio, settings |

## Daily surfaces

| Path | Purpose |
|------|---------|
| `/dashboard` | Agency overview |
| `/clients` | Client CRUD, email history, Drive ensure |
| `/meetings` | Transcripts (manual first) |
| `/requirements` | Review AI requirement versions |
| `/ai-studio` | Multi-provider generation (via n8n) |
| `/websites` | WordPress associations / apply |
| `/versions` | Immutable history + restore |
| `/sync` | Conflicts and two-way sync |
| `/qa` | Playwright QA reports |
| `/approvals` | Agency publish authorisation |
| `/automations` | Workflow monitoring (sanitised) |
| `/backups` | Schedules, status, recovery drills |

## Critical rules

1. **Never trust browser `client_id`** — membership resolves identity.
2. **Publish** requires exact version ID + content hash, passed QA, client approval, agency authorisation.
3. **Restore** creates a new version; requires fresh approval before production publish.
4. **Backups:** Drive history alone is not DR; run disposable recovery drills; do not approve retention deletion casually.
5. **Integrations** show `not_configured` until live-verified — do not treat stubs as live.
6. **AI keys** stay in n8n only.

## Incident / failure

1. Open `/automations` — check sanitised error + correlation ID.
2. Use bounded **Retry** if attempts remain.
3. Acknowledge failure alerts after triage.
4. For failed publishes, use pre-publish backup rollback procedures.
5. Escalate production recovery to agency admin only.

## Onboarding a client

1. Client may self-register on `/register` (no invitation token). That creates a **pending signup request**.
2. Open **Signup requests** (`/signup-requests`) — or the in-app notification — and **Approve** or **Reject**.
3. Approval activates the client account (creates/links client + portal membership). Then ensure Drive folder (`04` / reconcile `07`) as needed.
4. Associate WordPress staging site; never publish unapproved versions.
5. Staff-initiated invitation tokens (`POST /api/invitations`) remain optional for email-bound invites.
