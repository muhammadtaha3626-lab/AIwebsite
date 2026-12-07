# Unsupported / out of PoC scope

This PoC intentionally supports only:

- `container`
- `heading`
- `text`
- `image`
- `button`

## Explicitly unsupported in this phase

- Hero / services / testimonials / CTA composites
- Navigation, header, footer
- Contact forms
- Theme Builder / Elementor Pro widgets
- Global styles kits beyond basic widget settings
- Arbitrary HTML embeds / whole-page HTML widgets
- Nested responsive breakpoints parity with design tokens
- Media library upload/import of remote assets (URL reference only)
- Automatic conflict resolution for concurrent Elementor edits
- Guaranteed save-event webhooks (pending live verification of Elementor hooks)

## Conditional

- Elementor **container** element requires Elementor versions that expose containers (Elementor 3.6+ container experiment / default in later 3.x). If containers are unavailable on the target version, the adapter must be revised — do not silently fall back to an HTML widget.
