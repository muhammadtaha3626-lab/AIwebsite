# Website Schema

**Project:** AI-Powered Website Production Platform  
**Purpose:** Platform-independent website JSON — shared representation for AI generation, storage, and Elementor mapping  
**Status:** PoC subset `0.1.0-poc` retained for Elementor PoC. Production generation schema `1.0.0` implemented under `src/lib/website-schema` (shared by OpenAI / Gemini / Claude). Elementor mapping of the full registry remains pending live staging validation.

All AI providers must return payloads that validate against this schema (after normalisation). The WordPress plugin maps **supported** component types to native Elementor structures. Unsupported types must be listed explicitly — never claim universal Elementor compatibility. Do **not** represent an entire site as a single HTML widget.

---

## 1. Design goals

1. Stable component IDs across AI revisions and Elementor edits.
2. Separable content, structure, and design tokens.
3. Versionable, hashable, immutable snapshots.
4. Controlled registry of component types.
5. Clear `unsupported` / `warnings` channels.

---

## 2. Top-level document

```json
{
  "schemaVersion": "1.0.0",
  "site": {
    "id": "uuid-or-stable-string",
    "name": "string",
    "locale": "en",
    "designTokens": { },
    "stylingSettings": { },
    "navigation": { },
    "pages": []
  },
  "assets": [],
  "registryVersion": "1.0.0",
  "warnings": [],
  "unsupportedComponents": []
}
```

### `designTokens` (illustrative)
```json
{
  "colors": { "primary": "#0B1F33", "secondary": "#2F6FED", "background": "#FFFFFF", "text": "#102A43" },
  "typography": {
    "fontFamilies": { "heading": "…", "body": "…" },
    "scales": { "h1": {}, "body": {} }
  },
  "spacing": { "unit": 8 },
  "radii": {},
  "shadows": {}
}
```

Exact token enums evolve with the Elementor PoC; keep provider-agnostic.

---

## 3. Page and component model

### Page
```json
{
  "id": "page_home",
  "slug": "/",
  "title": "Home",
  "seo": { "title": "", "description": "" },
  "root": { "id": "root", "type": "container", "children": [] }
}
```

### Component node
```json
{
  "id": "cmp_stable_id",
  "type": "heading",
  "props": { },
  "styles": { },
  "children": [],
  "meta": {
    "source": "ai" | "elementor" | "import",
    "locked": false
  }
}
```

- `id` must be stable and unique within the site document.
- Unknown `type` values → push to `unsupportedComponents` with path; do not invent Elementor mappings.

---

## 4. Component registry (initial)

| Type | Status | Notes |
|------|--------|--------|
| `container` | supported | Layout wrapper |
| `heading` | supported | |
| `text` | supported | |
| `image` | supported | Asset ref required |
| `button` | supported | |
| `hero` | supported | Composite of allowed primitives preferred |
| `services` | supported | Service section |
| `testimonials` | supported | |
| `cta` | supported | Call to action |
| `navigation` | supported | |
| `header` | conditional | Where Elementor/theme supports |
| `footer` | conditional | Where Elementor/theme supports |
| `contact_form` | conditional | Where supported; no arbitrary script injection |
| `html_embed` | **unsupported** by default | Forbidden as whole-site strategy |

Composites (`hero`, `services`, etc.) should expand to documented Elementor widget/container patterns in the plugin registry map.

---

## 5. Assets

```json
{
  "id": "asset_1",
  "kind": "image" | "video" | "file",
  "driveFileId": "optional",
  "url": "optional",
  "alt": "string",
  "mimeType": "string",
  "contentHash": "optional"
}
```

Prefer Drive file IDs / platform asset IDs over hotlinking untrusted URLs. SSRF controls apply when resolving external references.

---

## 6. Content hash

`content_hash` is computed over a canonical serialisation of the website JSON (and agreed Elementor-critical fields) for approval and conflict detection. Algorithm TBD in implementation (document in `DECISIONS.md`); must be stable across key ordering.

---

## 7. Elementor mapping rules

1. Only registry-supported types map to native Elementor widgets/containers.
2. Preserve `id` in Elementor custom attributes or plugin-managed map.
3. On Elementor save: emit components with ids, `baseVersionId`, and hashes.
4. Plugin must reject/ignore execution of arbitrary PHP/JS from AI payloads.
5. Headers/footers/forms: feature-detect; if unavailable, mark conditional support failure without pretending success.

---

## 8. PoC minimal document (`0.1.0-poc`)

Canonical fixture: `packages/website-schema/fixtures/poc-minimal.json`

Single page with:

- one `container` root
- one `heading`
- one `text`
- one `image`
- one `button`

Success criteria (live staging): native Elementor structures created; Elementor opens page; widgets editable; snapshot export/restore; restored page editable. See `docs/ELEMENTOR_POC.md`.

---

## 9. Validation

- JSON Schema (and TypeScript types) will live under `packages/website-schema` in later phases.
- Next.js and n8n must validate before persistence and before WP apply.
- AI output is untrusted until validated.
