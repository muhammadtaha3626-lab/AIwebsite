# Elementor Technical Proof of Concept

**Status:** Harness + plugin delivered; **live Elementor UI validation BLOCKED** on this development machine (PHP/WordPress not installed).  
**Production extension:** `wordpress-plugin/aiwp-wp-integration` reuses PoC Free mappings and must not replace this PoC plugin.  
**Rule:** Do not claim Elementor compatibility until the manual checklist passes on disposable staging.

## Scope

- Minimal platform website JSON (`schemaVersion: 0.1.0-poc`)
- Supported components only: container, heading, text, image, button
- Custom plugin: `wordpress-plugin/aiwp-elementor-bridge`
- Native Elementor widget/container mapping via version-isolated adapter (`Elementor_Adapter_V3`)
- Authenticated REST import / snapshot export / restore-to-new-draft
- **Forbidden:** whole-page HTML widget

## Artefacts

| Artefact | Path |
|----------|------|
| JSON Schema | `packages/website-schema/poc-v0.1.0.json` |
| Fixture | `packages/website-schema/fixtures/poc-minimal.json` |
| Plugin | `wordpress-plugin/aiwp-elementor-bridge/` |
| Adapter | `.../includes/adapters/class-elementor-adapter-v3.php` |
| WP harness | `.../bin/run-poc-harness.php` |
| Node preflight | `scripts/elementor-poc-harness.mjs` |
| Manual checklist | `wordpress-plugin/aiwp-elementor-bridge/docs/MANUAL_TEST_CHECKLIST.md` |
| Unsupported list | `wordpress-plugin/aiwp-elementor-bridge/docs/UNSUPPORTED.md` |

## REST (authenticated)

Base: `/wp-json/aiwp-eb/v1`

Auth: logged-in user with `edit_pages` **or** header `X-AIWP-POC-Secret` matching `AIWP_EB_POC_SECRET`.

| Method | Route | Purpose |
|--------|-------|---------|
| GET | `/health` | Compatibility probe |
| POST | `/import-fixture` | Import bundled fixture → draft page |
| POST | `/import` | Import JSON body → draft page |
| GET | `/snapshots/{postId}` | Export Elementor snapshot |
| POST | `/snapshots/restore` | Restore snapshot → new draft |

## Live validation matrix

| # | Check | Status on this machine |
|---|--------|-------------------------|
| 1 | Page renders correctly | **blocked** (no WP) |
| 2 | Elementor opens the page | **blocked** |
| 3 | Elements visually editable | **blocked** |
| 4 | Manual changes exportable | **blocked** (API path implemented) |
| 5 | Snapshot storable | **blocked** (API path implemented) |
| 6 | Snapshot restore to new draft | **blocked** (API path implemented) |
| 7 | Restored page remains editable | **blocked** |

## How to unblock

1. Use a **disposable** local/staging WordPress (never production).
2. Install Elementor Free; record WP + Elementor versions.
3. Deploy this plugin; set `AIWP_EB_POC_SECRET`.
4. Run `scripts/elementor-poc-harness.mjs` then `wp eval-file .../run-poc-harness.php`.
5. Complete the manual checklist; record results in `DECISIONS.md`.
