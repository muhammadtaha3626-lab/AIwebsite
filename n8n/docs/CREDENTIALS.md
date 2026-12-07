# Credential binding (no secrets in workflow JSON)

Foundation workflows (`00`–`02`) embed **placeholders only**. Bind real values in n8n env / credential manager before activation.

## Next.js (server)

| Variable | Role |
|----------|------|
| `N8N_BASE_URL` | Origin of self-hosted n8n (no trailing slash required) |
| `N8N_WEBHOOK_HMAC_SECRET` | Shared HMAC secret for outbound triggers + inbound callbacks |
| `N8N_TRIGGER_TIMEOUT_MS` | Per-attempt HTTP timeout (default `15000`) |
| `N8N_MAX_TRIGGER_ATTEMPTS` | Trigger retry limit (default `3`) |

## n8n environment

| Variable | Role |
|----------|------|
| `AIWP_CALLBACK_BASE_URL` | Next.js origin reachable from n8n (e.g. `http://host.docker.internal:3000`) |
| `AIWP_HMAC_SIGNATURE_PLACEHOLDER` | Temporary stand-in in exported HTTP nodes — **replace** with Expression/Code that computes `hex(HMAC_SHA256(secret, timestamp + '.' + rawBody))` before go-live |

## Binding steps

1. Set Next.js secrets in `.env.local` (never commit).
2. Set matching HMAC secret in n8n (env or credential store).
3. Open each HTTP Request callback node; replace `AIWP_HMAC_SIGNATURE_PLACEHOLDER` with a live signature expression.
4. Do not paste AI provider keys into workflow JSON — use n8n Credential Manager when later AI workflows are added.

## Signature contract

- Header `x-aiwp-signature`: hex HMAC-SHA256
- Header `x-aiwp-timestamp`: ISO-8601
- Header `x-aiwp-correlation-id`: correlation UUID/string
- Canonical string: `${timestamp}.${rawBody}`
