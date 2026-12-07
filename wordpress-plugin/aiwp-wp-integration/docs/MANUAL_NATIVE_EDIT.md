# Manual native Elementor edit checklist

Use a **disposable staging** WordPress only. Do not run against production.

## Prerequisites

1. WordPress 6+ and Elementor Free 3.x installed
2. `aiwp-wp-integration` activated
3. `AIWP_WP_HMAC_SECRET` set in `wp-config.php`
4. Site identity configured (`POST /wp-json/aiwp-wp/v1/identity`) with client/project/website IDs
5. Optional: keep PoC plugin available for harness comparisons — do not delete it

## Checklist

| # | Check | Pass? | Notes |
|---|--------|-------|-------|
| 1 | `GET /wp-json/aiwp-wp/v1/health` returns ready | | |
| 2 | Import validated website JSON → draft pages created | | |
| 3 | Draft page opens in Elementor (`action=elementor`) | | |
| 4 | Heading / text / image / button editable visually | | |
| 5 | Hero / services composites editable as containers/widgets | | |
| 6 | No whole-page HTML widget used | | |
| 7 | Page export snapshot returns Elementor data + platform id map | | |
| 8 | Preview URL loads draft preview | | |
| 9 | Cross-client identity mismatch is rejected (403) | | |
| 10 | Pro form skipped / fallback when Pro absent | | |

## Recording results

When complete, update `docs/DECISIONS.md` / `docs/ELEMENTOR_POC.md` live validation matrix and set connection `live_verified=true` only after pass.

Until then, platform UI must show `liveNativeEditTest: pending_manual` and must not claim successful live Elementor editing.
