# WordPress plugins

## PoC — `aiwp-elementor-bridge`

Disposable staging harness for Elementor Free PoC (`0.1.0-poc`). **Do not discard.** Still used for early adapter validation.

See `aiwp-elementor-bridge/docs/MANUAL_TEST_CHECKLIST.md`.

## Production — `aiwp-wp-integration`

Production-oriented bridge for website JSON `1.0.0` → native Elementor **draft** pages.

- Preserves PoC Free mappings (container, heading, text, image, button)
- Controlled registry with Free-safe composites and Pro dependency gates
- HMAC auth + site identity (client/project) to prevent cross-client updates
- Draft/staging apply only — no whole-site HTML widget, no arbitrary PHP

Docs:

- `aiwp-wp-integration/docs/SUPPORTED_COMPONENTS.md`
- `aiwp-wp-integration/docs/MANUAL_NATIVE_EDIT.md`

REST base: `/wp-json/aiwp-wp/v1`
