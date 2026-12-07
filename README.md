# AI-Powered Website Production Platform

Secure agency platform for client management, meeting transcripts, multi-provider AI website generation (via n8n), Elementor editing, versioning, approvals, and publishing.

Canonical specs: [`docs/`](./docs/). Decisions: [`docs/DECISIONS.md`](./docs/DECISIONS.md). Progress: [`docs/PROGRESS.md`](./docs/PROGRESS.md).

## Repository layout

| Path | Purpose |
|------|---------|
| `src/app/` | Next.js App Router (`/admin`, `/portal`, APIs) |
| `src/components/` | Shared UI (MUI shell, providers) |
| `src/features/` | Feature modules (later phases) |
| `src/lib/` | Shared utilities, API helpers, Supabase clients |
| `src/services/` | Server-oriented service functions |
| `src/types/` | Shared TypeScript types |
| `src/theme/` | MUI theme |
| `src/config/` | App + env configuration |
| `supabase/migrations/` | Database migrations |
| `supabase/tests/` | DB/RLS tests |
| `n8n/workflows/` | Importable n8n workflow JSON |
| `n8n/docs/` | Workflow notes |
| `wordpress-plugin/` | Custom Elementor integration plugin |
| `qa-runner/` | Docker Playwright QA worker (later) |
| `tests/` | E2E and shared tests |
| `docs/` | Project documentation |

## Prerequisites

- Node.js 20+
- npm

## Installation

```bash
npm install
cp .env.example .env.local
# Fill placeholders only when real services are provisioned.
# Until then integrations must remain not_configured.
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Health: [http://localhost:3000/api/health](http://localhost:3000/api/health).

## Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Development server |
| `npm run build` | Production build |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript `--noEmit` |
| `npm test` | Vitest |
| `npm run test:e2e` | Playwright smoke tests |

## Stack

- Next.js App Router, TypeScript strict, Material UI + Emotion
- Supabase client libraries (not configured until provisioned)
- Zod, React Hook Form
- Vitest, Playwright, ESLint
- npm with committed `package-lock.json`

Runtime AI calls go through self-hosted n8n only — never Cursor and never directly from Next.js.
