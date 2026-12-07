# Security

**Project:** AI-Powered Website Production Platform  
**Status:** Security baseline for design and implementation

---

## 1. Principles

1. Least privilege for humans, services, and AI context.
2. Defence in depth: RLS + server checks + n8n checks + WP auth.
3. Never trust the browser, AI models, or unauthenticated webhooks for tenancy.
4. Secrets never in client bundles, git, or logs.
5. Treat transcripts, uploads, website content, and AI output as untrusted.
6. Agency retains final publishing authority; AI cannot self-publish.

---

## 2. Secrets and credentials

| Secret | Allowed location |
|--------|------------------|
| Supabase service role | Server / n8n only |
| Supabase anon key | Client OK if RLS correct; still validate server-side |
| AI provider API keys | **n8n credential manager only** |
| Webhook HMAC secrets | Server + n8n env |
| Google Drive service account / OAuth secrets | Server/n8n only |
| WordPress integration keys | WP config + server/n8n |

Forbidden: hardcoding keys; exposing privileged keys in Next.js client JS; storing AI keys in Supabase rows or browser localStorage.

---

## 3. Authentication and roles

- Supabase Auth; invitation-based account creation and email verification.
- Primary roles: **Super Admin**, **Agency Staff** (granular permissions), **Client**.
- Surfaces: `/admin` (agency), `/portal` (client). Clients access only authorised `client_id` records.
- Sensitive actions require authenticated session + RBAC + audit event.

### Critical actions (audit required)
Client create/email change, Drive ensure, transcript link resolve, requirement approve, generation trigger, version restore, approval grant/revoke, publish, backup delete (only when policy exists), role changes.

---

## 4. Authorisation and isolation

- Every client-specific record references permanent client UUID.
- RLS on all tenant tables.
- Route Handlers re-check ownership using session → profile → client.
- n8n workflows re-load client binding from DB before mutations.
- WordPress plugin verifies signed requests and site↔project↔client binding.
- Do not send unrelated client data to AI providers.
- Multi-provider send only with permission + configured policy.

---

## 5. Webhooks, replay, idempotency

- Authenticated signed requests (HMAC or equivalent).
- Timestamp validation with skew window.
- Replay protection (nonce or idempotency key store).
- Idempotency keys on Drive folder creation, generation jobs, publish, backup.

---

## 6. Input validation, SSRF, and uploads

- Zod (or equivalent) on all external inputs.
- **SSRF:** Restrict outbound integration requests to approved destinations where applicable; block unauthorised private-network access; validate redirects and resolved addresses.
- **Uploads:** size limits, MIME validation, malware scanning, quarantine; files unavailable for processing until required security checks complete (scanner product pending live selection).
- Prompt injection must not change roles, approvals, or publish authority.
- Never execute arbitrary AI-generated PHP or JavaScript.
- Website JSON validated against schema + component registry before apply.
- Output encoding to prevent XSS; CSRF protections on cookie session mutations.

---

## 7. Publishing integrity

- Approval records bind `website_version_id` + `content_hash`.
- Publish endpoint verifies match; n8n re-checks before deploy.
- Any new modification / new hash **invalidates** prior publishing approval.
- Restore creates new version; requires fresh approval before production publish.
- Human review mandatory in QA process; automated checks are assistive only.

---

## 8. Logging and privacy

- Redact secrets, tokens, raw credentials, and unnecessary PII from logs.
- Prefer client UUID in logs over full transcript bodies.
- Workflow logs not exposed to client portal.

---

## 9. Threat notes (non-exhaustive)

| Threat | Mitigation |
|--------|------------|
| Cross-client IDOR | RLS + server ownership + tests |
| Webhook forgery | Signatures + timestamp + replay store |
| Silent AI provider switch | Job stores provider; workflows forbid failover |
| Whole-site HTML widget bypass | Registry + schema rules + plugin rejection |
| Concurrent Elementor overwrite | Base version + hash + conflict queue |
| Backup exfiltration | Scoped credentials; independent storage ACLs |
| Dependency on Cursor AI | Explicitly out of runtime architecture |

---

## 10. Verification expectations

- Automated tests for isolation and approval gates.
- Phase 12 security review against this document.
- No “connected” UI for unconfigured integrations.
