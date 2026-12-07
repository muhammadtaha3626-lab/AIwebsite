# n8n workflow audit report

**Generated:** 2026-11-30  
**Target:** `https://n8n.bestechvision.com`  
**Method:** Static scan of `n8n/workflows/*.json` + live `POST /webhook/aiwp/*` probes  
**Artefact:** `n8n/scripts/audit-workflows-report.json`

> **Update (same day):** Easy repo fixes applied — see [`EASY_FIXES_REPORT.md`](./EASY_FIXES_REPORT.md).  
> Static `$env`/WebCrypto Code issues are **cleared in repo**. Live n8n still needs **re-import + HMAC paste** before probes go green.

---

## Executive summary

| Metric | Count |
|--------|------:|
| Workflows (00–48) | 49 |
| Webhook workflows probed | 48 |
| Live JSON response (healthy path) | ~10+ with valid payloads |
| Live empty HTTP 200 (fail before Respond) | Majority of callback-signed workflows |
| Repo Code nodes with `$env` HMAC / Web Crypto | **38** |
| Repo Code nodes with `$env` feature flags | **8** |

**Primary systemic cause:** this n8n host **blocks `$env` in Code nodes** and has **no Web Crypto**. Most Sign Callback nodes still use `$env.AIWP_HMAC_SECRET` + `crypto.subtle`, so executions die before/during callback signing. `00-error-handler` already uses the correct **paste-HMAC** pattern.

---

## Live probe results (by class)

### A. Working (returned JSON body)

| Webhook | Notes |
|---------|--------|
| `aiwp/health-check` | OK |
| `aiwp/manual-transcript-intake` | Accepts; Sign may still fail after respond if secret uses `$env` |
| `aiwp/transcript-normalisation` | Same as above |
| `aiwp/website-json-validation` | OK (validation errors expected without website payload) |
| `aiwp/integration-health-monitor` | Accepts probe |
| `aiwp/openai-generation` | Stub OK when `payload.provider=openai` + `model` set |
| `aiwp/gemini-generation` | Stub OK with provider/model |
| `aiwp/claude-generation` | Stub OK with `provider=anthropic` + model |
| `aiwp/ai-provider-router` | OK with provider/model |
| `aiwp/version-integrity-check` | OK with checksum fields |

### B. Broken on live (empty HTTP 200)

Includes (non-exhaustive): `dispatcher`, `client-registration`, Drive `04`–`07`, Meet/Zoom/Teams, requirements `13`–`15`, WP/sync/portal/publish/backup `21`–`47` (except health monitor).

**Typical symptom:** HTTP 200, **empty body**, execution **Error** in ~150–500ms.

**Interpretation:** first Code node or Sign path throws (often `$env` access) before `Respond to Webhook` emits JSON.

### C. Special cases

| Workflow | Status | Cause |
|----------|--------|--------|
| `09`/`10`/`11` Meet/Zoom/Teams | Live still empty | Repo JSON **fixed** to paste-HMAC; **not re-imported** to live n8n yet |
| `00` Error Handler | No webhook | Paste-HMAC pattern is the reference fix |
| AI `17`–`19` | Live OK as stubs | Not live-verified AI; credentials exist in n8n but stub says `live:false` |

---

## Error causes and solutions

### 1. Critical — `$env` + Web Crypto in Sign Callback

| | |
|--|--|
| **Affected** | ~38 workflows in repo (01, 03–08, 12–15, 21–27, 29–48, etc.) |
| **Cause** | Code node: `$env.AIWP_HMAC_SECRET` and/or `crypto.subtle`. Host blocks both. |
| **Evidence** | Empty 200 on live probes; `00` sticky note documents the same host limitation. |
| **Solution** | Replace Sign Callback with **paste-HMAC** JS from `00-error-handler.json`. In n8n UI, paste `N8N_WEBHOOK_HMAC_SECRET` into the `secret` constant. Do **not** commit the real secret. |

### 2. Critical — `$env` feature flags in Code nodes

| | |
|--|--|
| **Affected** | Drive `04`–`07`, backups `43`–`46`, (repo) Meet/Zoom/Teams bound flags before fix |
| **Cause** | Code reads `$env.AIWP_*_BOUND` / `$env.AIWP_BACKUP_LIVE` → throws on this host. |
| **Solution** | Use local constants in Code (`const X = 'false'`), flip to `'true'` only after live verification. Keep real env only for HTTP Request **expressions** like `AIWP_CALLBACK_BASE_URL` if those work on the host. |

### 3. High — Fixed repo not applied on live (Meet/Zoom/Teams)

| | |
|--|--|
| **Affected** | `09`, `10`, `11` |
| **Cause** | Repo patched; live instance still old `$env` Guard/Sign. |
| **Solution** | Re-import `09`/`10`/`11` JSON → paste HMAC into Sign Callback → Publish → re-probe. Expect `{ accepted:true, blocked:true }` until provider APIs are wired. |

### 4. High — HMAC placeholder after paste-HMAC migration

| | |
|--|--|
| **Affected** | Any workflow using `PASTE_SAME_SECRET_AS_N8N_WEBHOOK_HMAC_SECRET` until edited in UI |
| **Cause** | Placeholder intentionally fails until secret is pasted. |
| **Solution** | Copy secret from working `00` Sign Callback into each migrated workflow. |

### 5. Medium — Callback URL / ngrok

| | |
|--|--|
| **Affected** | All signed callbacks |
| **Cause** | Missing/wrong `AIWP_CALLBACK_BASE_URL`, or free ngrok interstitial without `ngrok-skip-browser-warning`. |
| **Solution** | Set callback base to public Next.js URL; keep skip header on HTTP Request nodes (already in JSON). |

### 6. Medium — Probe/input validation (not a platform outage)

| | |
|--|--|
| **Affected** | AI router/providers, integrity check, etc. |
| **Cause** | Missing required fields (`provider`, `model`, checksums) → Code throws → empty 200. |
| **Solution** | Always send contract payload from Next.js; for manual tests include required fields. |

### 7. Info — Intentional stubs / not live-verified

| | |
|--|--|
| **Affected** | AI providers, Meet/Zoom/Teams retrieval, backups until `AIWP_BACKUP_LIVE`, WP Elementor, etc. |
| **Cause** | By design: `not_configured` / stub until credentials + live test. |
| **Solution** | Wire credentials, run disposable live test, only then flip bound flags / `live_verified`. Never fabricate “connected”. |

### 8. Info — Export `active:false` vs live Published

| | |
|--|--|
| **Cause** | Repo exports inactive; live may already be Published (all 48 webhooks registered). |
| **Solution** | Treat Publish as an ops step after HMAC/credentials are bound. |

---

## Recommended fix order

1. **Batch-migrate Sign Callbacks** for all workflows still on `$env`/`crypto.subtle` → paste-HMAC (same as `00`).
2. **Replace `$env` feature flags** in Code with local constants (`04`–`07`, `43`–`46`).
3. **Re-import + paste secret** for `09`/`10`/`11` (already patched in repo).
4. **Re-run** `node n8n/scripts/audit-workflows.mjs` (extend payloads for AI) until empty-200 count drops.
5. Only then wire real Zoom/Meet/Drive/AI live nodes and flip bound / `live_verified`.

---

## How to re-test

```bash
node n8n/scripts/audit-workflows.mjs
```

Report JSON: `n8n/scripts/audit-workflows-report.json`
