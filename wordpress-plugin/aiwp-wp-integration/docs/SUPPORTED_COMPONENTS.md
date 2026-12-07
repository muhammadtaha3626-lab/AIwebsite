# Supported and unsupported components

**Plugin:** `aiwp-wp-integration` v1.0.0  
**Schema:** website JSON `1.0.0`  
**Rule:** Do not claim universal Elementor compatibility. Paid/Pro widgets are never assumed.

The PoC plugin (`aiwp-elementor-bridge`) remains available. Production adapter **preserves** PoC Free mappings for `container`, `heading`, `text`, `image`, `button`.

## Supported (Elementor Free primitives / Free-safe composites)

| Type | Mapping | Notes |
|------|---------|--------|
| `container` | Elementor container | Same strategy as PoC adapter |
| `heading` | `heading` widget | PoC-preserved |
| `text` | `text-editor` widget | PoC-preserved; `wp_kses_post` |
| `image` | `image` widget | Media library sideload when possible |
| `button` | `button` widget | PoC-preserved |
| `hero` | Composite container | heading + text + optional image/button |
| `services` | Composite container | heading + item headings/text |
| `testimonials` | Composite container | quotes as text + author headings |
| `cta` | Composite container | heading + button |
| `navigation` | Button row container | Free-safe; does not assume Pro nav-menu |

## Conditional

| Type | Requirement | Fallback |
|------|-------------|---------|
| `contact_form` | Elementor Pro Form widget | CTA placeholder (Free) |
| `header` | Theme Builder (Pro) for true headers | Page section container |
| `footer` | Theme Builder (Pro) for true footers | Page section container |

## Unsupported / forbidden

| Type | Reason |
|------|--------|
| `html_embed` | Whole-site / arbitrary HTML widget forbidden |
| `script` / `custom_code` / `raw_html` | Arbitrary code never executed |
| Unknown types | Rejected by schema + registry |

## Dependency validation

Before mapping, the plugin checks:

1. Elementor Free availability (required)
2. Elementor Pro presence before Pro-only widgets
3. Container availability warnings on older Elementor versions
4. Site identity (client/project) before apply — blocks cross-client updates

## Live native Elementor editing

Automated tests cannot prove visual editability without WordPress. Status remains **`pending_manual`** until `docs/MANUAL_NATIVE_EDIT.md` passes on disposable staging.
