# Project Requirements

**Project:** AI-Powered Website Production Platform  
**Status:** Requirements baseline (architecture decisions applied — see `DECISIONS.md`)  
**Audience:** Engineers, architects, automation authors, WordPress plugin developers

This document preserves the full product requirements. Implementation must follow these requirements, `DECISIONS.md`, and `DEVELOPMENT_PLAN.md`. Account-specific integration capabilities remain pending live verification (`DECISIONS.md` V-*).

### Baseline decisions (summary)
- Manual transcripts first; Meet/Zoom/Teams auto later and conditional.
- Agency Google Workspace Shared Drive (OAuth preferred; service account optional).
- Self-hosted n8n (Docker); AI only via n8n.
- Separate WordPress per client site; Elementor Free first; Pro conditional.
- `/admin` + `/portal`; roles Super Admin / Agency Staff / Client (Supabase Auth, invitations).
- JSONB working data + object storage for large snapshots; SHA-256 content hashes.
- S3-compatible backups; proposed 30 daily / 12 monthly retention (no auto-delete until approved).
- Playwright QA in Docker runner via n8n; in-app + email notifications only.
- Official free MUI Dashboard template; npm single repo with `src/` app layout plus `supabase/`, `n8n/`, `wordpress-plugin/`, `qa-runner/`, `tests/`, `docs/`.

---

## 1. Objective

Build a secure, scalable, production-ready platform that allows a website development agency to:

- Manage clients
- Process meeting transcripts
- Understand business requirements
- Generate websites using multiple AI providers
- Edit websites visually through Elementor
- Preserve website versions and manage revisions
- Collect approvals
- Publish approved websites

---

## 2. Mandatory technology stack

### Frontend
- Next.js App Router
- TypeScript (strict mode)
- Material UI
- Emotion
- Free official Material UI dashboard templates ([MUI templates](https://mui.com/material-ui/getting-started/templates/))
- MUI X Data Grid Community
- React Hook Form
- Zod

### Backend
- Next.js Route Handlers
- Server-side TypeScript services
- Supabase PostgreSQL
- Supabase Authentication

### Automation
- n8n as the central automation orchestrator
- Importable n8n workflow JSON files

### Runtime AI providers
- OpenAI GPT
- Google Gemini
- Anthropic Claude

**All runtime AI API calls must execute through n8n.**

**Never** use Cursor, Cursor APIs, Cursor credentials, or Cursor AI services as part of the application’s runtime architecture.

### Storage
- Agency-owned Google Drive
- Supabase for structured records and metadata
- Configurable independent backup storage

### Website production
- WordPress
- Elementor
- Custom PHP WordPress integration plugin
- Platform-independent website JSON schema

### Testing
- Vitest
- Playwright
- ESLint
- TypeScript type checking

### Explicitly forbidden
- Tailwind CSS, Bootstrap, or competing component frameworks
- Paid MUI packages or unlicensed templates
- Hardcoded API keys / secrets in client-side JavaScript
- Fake metrics or pretend that integrations are connected
- Application-side replacement of n8n for automated business processes
- Silent AI provider failover
- Generating entire websites as a single HTML widget
- Claiming universal Elementor compatibility

---

## 3. Core business requirements

### A. Client identification

- Every client must have a unique **verified** email address.
- The email is the human-readable **Client ID**.
- Also generate a permanent internal **UUID** for database relationships.
- Changing a client’s email must **not** change their internal ID, Google Drive folder, website history, or previous records.
- Support multiple website projects under the same client.

### B. Permanent Google Drive storage

- Each client must have exactly one permanent parent folder.
- Store the actual Google Drive **folder ID** in Supabase.
- Never identify a folder only by its name.
- Before creating a folder, check whether the client already has one.
- Reuse the same parent folder for all future meetings, files, websites, and revisions.
- Implement idempotency, database locking, and reconciliation to prevent duplicate folder creation.
- Organise files into appropriate subfolders for: transcripts, requirements, brand assets, website projects, versions, feedback, approvals, backups.

### C. Client data isolation

- Every client-specific record must reference the permanent internal client UUID.
- Implement Supabase Row Level Security (RLS).
- Clients must never access another client’s data.
- Validate client ownership in server-side APIs, n8n workflows, and WordPress integrations.
- Do not trust client IDs supplied by browsers, AI models, or unauthenticated webhooks.
- Do not send unrelated client information to AI providers.

### D. Meeting transcripts

Support:
- Google Meet
- Zoom
- Microsoft Teams
- Manual transcript uploads

Automatic retrieval depends on provider capabilities, account permissions, transcription settings, and participant consent (see unresolved dependencies).

- Manual upload must always remain available.
- Store original transcripts without overwriting them.
- Every transcript must be linked to the correct client and project.
- If client identity is ambiguous, send the transcript to a **manual review queue**.

### E. Continuous requirement analysis

- New meetings must update the existing client context rather than create unrelated projects.
- Retrieve relevant approved requirements, previous transcripts, brand guidelines, and website versions.
- Extract: business information, website objectives, target audience, required pages, content requirements, brand guidelines, colours, typography, functional requirements, design preferences, reference websites, requested changes, conflicting instructions, missing information.
- Maintain versioned requirements and brand blueprints.
- Require human review for important conflicts and requirement changes.

### F. Multiple AI providers

- Support GPT, Gemini, and Claude.
- Allow authorised users to select a provider and model.
- Keep provider configuration separate from business logic.
- All providers must return the same validated internal website structure.
- Record provider, model, prompt version, token usage where available, timestamps, and generation results.
- Do not silently switch providers when a request fails.
- Do not send client data to multiple providers without the applicable permission and configured policy.

### G. Website generation

- Generate WordPress websites with native Elementor-compatible components.
- Do not generate entire websites as a single HTML widget.
- Create a platform-independent website JSON schema.
- Create a custom WordPress plugin that converts supported website components into native Elementor structures.
- Initial supported components: containers, headings, text, images, buttons, hero sections, service sections, testimonials, calls to action, navigation, headers and footers where supported, contact forms where supported.
- Use a controlled component registry.
- Clearly identify unsupported components.
- Never claim universal Elementor compatibility.

### H. Two-way synchronisation

- AI-generated changes and supported manual Elementor changes must synchronise with the shared website representation.
- Capture supported Elementor save events.
- Store stable component identifiers.
- Track base version IDs and content hashes.
- Before applying an AI revision, retrieve the latest saved website state.
- Detect concurrent edits and conflicts.
- Never silently overwrite manual changes.
- Send unresolved conflicts for human review.

### I. Website version history

Every important website version must be preserved independently of the AI provider.

Save: version number, parent version, source version, AI provider and model, generation timestamp, prompt references, transcript references, approved requirement version, website JSON, Elementor data, content, design tokens, styling settings, asset references, preview screenshots, QA results, feedback, approval records, restoration history.

- Version content snapshots must be **immutable**.
- Store later feedback, QA, and approvals as **related records** rather than rewriting historical snapshots.

### J. Version restoration

- Allow authorised users to select a previous version and restore it.
- Restore actual saved data rather than asking an AI provider to recreate the design.
- Restoration must create a **new** version.
- Never delete newer versions.
- Restore to staging first.
- Check dependencies and asset availability.
- Require fresh approval before publishing a restored version.

### K. Client portal

Clients may:
- Upload logos, images, videos, brand guidelines
- Submit testimonials and website content
- Share reference websites
- View website previews
- Submit revision requests and feedback
- Approve website versions
- View approved versions

Clients must **not** access internal agency settings, credentials, private workflow logs, or other clients’ information.

### L. Quality assurance and approval

Automated checks for: broken links, missing assets, navigation, responsive layouts, page loading, JavaScript errors, basic accessibility, Elementor compatibility, preview availability.

- Human review is mandatory.
- Publishing must require approval of the **exact** website version and **content hash**.
- A new modification invalidates the previous publishing approval.
- The agency retains final publishing authority.

### M. Backups and recovery

- Scheduled backups coordinated by n8n.
- Preserve website snapshots, database records, relevant assets, and WordPress configuration.
- Use independent backup storage where configured.
- Provide backup status, integrity verification, and recovery procedures.
- Do not delete backups until a retention policy has been explicitly configured.

### N. n8n orchestration

- All automated business processes must be coordinated through n8n.
- Next.js handles authentication, validation, secure APIs, and user interactions.
- Supabase stores durable business state.
- WordPress handles website rendering and visual editing.
- AI providers perform analysis and generation.
- n8n coordinates these services.
- Generate real importable n8n workflow JSON files.
- Do not replace n8n workflows with application-side automation.

---

## 4. UI and design requirements

- Use free official Material UI templates.
- Premium enterprise SaaS dashboard: responsive sidebar, top navigation, breadcrumbs, professional typography, consistent spacing.
- MUI Data Grid Community; reusable cards, dialogs, drawers, tabs, steppers; skeleton loading; empty states; error states; notifications; accessible forms; light and dark modes.
- Central MUI theme.
- No Tailwind, Bootstrap, or competing frameworks.
- No paid/unlicensed MUI.
- No fake metrics or pretend integrations.

---

## 5. Security requirements

- Never hardcode API keys; never expose secrets in client-side JavaScript.
- Privileged Supabase credentials server-side only.
- AI provider credentials in n8n credential manager.
- Authenticated and signed webhook requests; timestamp validation; replay protection; idempotency.
- Validate all external inputs with Zod (or equivalent) server-side.
- Treat transcripts, uploads, website content, and AI output as untrusted.
- Prevent prompt injection from changing system permissions or publishing authority.
- Do not execute arbitrary AI-generated PHP or JavaScript.
- Validate uploaded file types, sizes, and filenames.
- Prevent cross-client access, SQL injection, XSS, CSRF, and SSRF.
- Redact secrets and sensitive information from logs.
- Require role-based permissions and audit trails.

See also `SECURITY.md`.

---

## 6. Token / engineering optimisation rules (for contributors and agents)

- Do not scan the entire repository unnecessarily; read only relevant files and docs.
- Do not repeatedly explain the entire architecture.
- Do not regenerate working modules.
- Prefer existing components, services, and utilities.
- Make small targeted changes; do not install unnecessary dependencies; do not create duplicate components.
- Do not output complete source files in chat when they can be edited directly.
- Keep responses concise.
- Run targeted tests before full test suites.
- Implement only the currently requested phase; do not automatically proceed to the next phase.

---

## 7. Early Elementor proof-of-concept (PoC) requirement

Before full multi-page generation and two-way sync, an early PoC must demonstrate:

1. A minimal validated website JSON document for a single page (e.g. hero + services + CTA).
2. WordPress plugin import of that JSON into **native Elementor structures** (not one HTML widget).
3. Stable component IDs persisted through import.
4. Clear reporting of any unsupported nodes.
5. Round-trip capture of a supported Elementor save event back to the shared representation (even if conflict UX is stubbed).

The PoC gates later generation and sync phases. Details: `DEVELOPMENT_PLAN.md` Phase 4.
