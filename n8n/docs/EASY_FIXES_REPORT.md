# Easy fixes report — n8n host compatibility

**Date:** 2026-11-30  
**Scope:** Repo workflow JSON only (live n8n still needs re-import + secret paste)  
**Script:** `n8n/scripts/patch-easy-host-compat.mjs`  
**Validation:** `npm run n8n:validate` — passed

---

## What was wrong (easy cluster)

This n8n host blocks `$env` in Code nodes and has no Web Crypto. Most workflows still used:

- `$env.AIWP_HMAC_SECRET` + `crypto.subtle` in **Sign Callback**
- Same pattern in **Verify Inbound HMAC** (backups/health)
- `$env.AIWP_BACKUP_LIVE` / `$env.AIWP_GOOGLE_DRIVE_CREDENTIALS_BOUND` in Code

That caused empty HTTP 200 responses and Error executions on live probes.

---

## What we fixed in the repo

| Fix | Count | Detail |
|-----|------:|--------|
| Sign Callback → paste-HMAC | **38** | Same plain-JS HMAC as `00-error-handler` |
| Verify Inbound HMAC → paste-HMAC | **6** | Workflows `43`–`48` |
| Feature flags → local constants | **10** | Drive `04`–`07`, backups `43`–`46`, + related |
| Already paste-HMAC (skipped) | **3** | Meet/Zoom/Teams from prior fix |
| Unchanged (no Code env/crypto issue) | **10** | e.g. health-check, AI stubs without Sign |

**Post-fix static scan**

| Pattern in Code | Remaining |
|-----------------|----------:|
| `$env.AIWP_HMAC_SECRET` | **0** |
| `crypto.subtle` | **0** |
| `$env` backup/Drive flags | **0** |
| Paste-HMAC placeholder present | **42** |

HTTP Request expressions still use `={{ $env.AIWP_CALLBACK_BASE_URL }}` (expressions are OK on this host).

---

## What still needs you on live n8n

These are **ops steps** (cannot safely commit secrets):

1. **Re-import** patched JSON for affected workflows (or bulk-replace from `n8n/workflows/`).
2. Open each **Sign Callback** / **Verify Inbound HMAC** Code node.
3. Paste the same value as Next.js `N8N_WEBHOOK_HMAC_SECRET` (copy from working **AIWP 00 Error Handler → Sign Callback**).
4. **Publish** workflows.
5. Re-probe: `node n8n/scripts/audit-workflows.mjs`

Until re-import + paste, **live** will still show empty 200 for the old published graphs.

---

## Intentionally not “fixed” here (not easy / by design)

| Item | Why |
|------|-----|
| Real Zoom/Meet/Teams transcript API nodes | Needs live account verification (V-001–V-003) |
| Real Drive upload/provision API nodes | Needs live Google credential binding + flip Drive constant to `'true'` |
| Real backup execution | Flip `AIWP_BACKUP_LIVE` constant only after real backup wiring |
| AI live provider calls | Stubs OK; mark `live_verified` only after credentialed runs |
| Flipping dashboard `integration_settings` to configured | Only after successful live tests |

---

## Recommended next actions (priority)

1. Re-import + paste HMAC for **high-traffic** paths first: `01` dispatcher, `03` client-registration, `08` manual transcript, `12` normalisation, `13`–`15` requirements, `21` generation orchestrator.
2. Then Drive `04`–`07`, portal `33`–`37`, publish `40`–`42`, backups `43`–`46`.
3. Re-import Meet/Zoom/Teams `09`–`11` (already patched earlier).
4. Re-run audit; confirm empty-200 count drops.
5. Only then wire real provider APIs and flip local `'false'` → `'true'` constants.

---

## Files / tooling

- Patch report JSON: `n8n/scripts/patch-easy-host-compat-report.json`
- Prior full audit: `n8n/docs/WORKFLOW_AUDIT_REPORT.md`
- Credential notes: `n8n/docs/CREDENTIAL_BINDING.md`
