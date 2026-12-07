# QA runner

Dedicated Docker-based Playwright execution environment for website QA.

## Rules

- n8n coordinates QA jobs.
- Do **not** run long browser QA inside Next.js Route Handlers.
- Arbitrary untrusted URLs must not reach internal network resources (SSRF guards in `src/ssrf.mjs`).

## Endpoints

- `GET /health`
- `POST /run` `{ "targetUrl": "https://…" }` → Playwright report + screenshot paths
- `POST /render-html` `{ "html": "<!doctype html>…" }` → desktop/mobile PNG data URLs for design concepts (blocks external network)

Optional header: `x-aiwp-qa-secret` when `AIWP_QA_RUNNER_SECRET` is set.

## Local

```bash
cd qa-runner
npm install
npx playwright install chromium
npm start
```

## Docker

```bash
docker build -t aiwp-qa-runner .
docker run --rm -p 8090:8090 -e AIWP_QA_RUNNER_SECRET=dev aiwp-qa-runner
```

Compose service: see `n8n/docker-compose.yml` (`qa-runner`).
