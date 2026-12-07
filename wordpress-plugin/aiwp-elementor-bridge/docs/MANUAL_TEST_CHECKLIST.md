# Manual Elementor PoC checklist

**Environment:** disposable local/staging WordPress only. Never production.

## Preconditions

- [ ] WordPress version recorded: __________
- [ ] Elementor Free version recorded: __________
- [ ] Elementor Pro installed? Yes / No (PoC must not require Pro)
- [ ] Plugin `aiwp-elementor-bridge` activated
- [ ] `AIWP_EB_POC_SECRET` configured (or authenticated editor session)

## Automated API harness

- [ ] `GET /wp-json/aiwp-eb/v1/health` returns ready
- [ ] `POST /wp-json/aiwp-eb/v1/import-fixture` creates a **draft** page
- [ ] Draft is not published automatically
- [ ] Response includes stable `idMap` and `contentHash`

## Visual / Elementor UI (required for “compatibility” claim)

1. [ ] Draft page renders correctly on the front end (preview)
2. [ ] Elementor editor opens the page (`post.php?post=ID&action=elementor`)
3. [ ] Heading, text, image, and button are individually selectable and visually editable
4. [ ] After a manual edit, `GET /wp-json/aiwp-eb/v1/snapshots/{postId}` exports changed data
5. [ ] Exported snapshot is stored (file or response body retained)
6. [ ] `POST /wp-json/aiwp-eb/v1/snapshots/restore` creates another draft from the snapshot
7. [ ] Restored draft opens in Elementor and remains editable

## Result

- Live validation status: `passed` / `failed` / `blocked`
- Notes / failures: ________________________________________________
- Update `docs/DECISIONS.md` and `docs/ELEMENTOR_POC.md` with outcomes
- **Do not** claim Elementor compatibility unless all seven UI checks passed
