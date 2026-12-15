# AIWP Export to Figma

Imports an AI-generated website from the dashboard into the open Figma file as editable frames. Text, images, fills, borders, and basic layout become native Figma layers. This plugin does not call the Figma REST API to create nodes, and it does not change how designs are generated.

CSS support is partial. Unsupported properties are skipped and reported as warnings. Generated JavaScript is stripped and never executed.

## Use it

1. In the website preview, click **Export to Figma** and copy the app URL and token. The token expires in 15 minutes.
2. In Figma, choose **Plugins → Development → Import plugin from manifest…** and select `figma-plugin/manifest.json` in the AIwebsite project.
3. Run **AIWP Export to Figma**.
4. Paste the app URL and token, then **Load pages**.
5. Choose pages and a viewport:
   - Desktop: 1440px
   - Tablet: 768px
   - Mobile: 390px
6. **Import selected pages**.

Each page becomes a frame inside a project frame named after the design. Importing again does not delete existing frames. Leave **Create a new version** checked to add `Project v2`, or turn it off to stop when that name is already on the canvas.

The plugin renders each page in a sandboxed iframe at the selected width, reads computed styles, and builds the layers from that layout. It does not scale a desktop screenshot.

## Rebuild the plugin sandbox

`code.ts` is the plugin runtime. Figma loads the compiled `code.js`.

```bash
npm run build
```

Run that from this directory after changing `code.ts`. It uses the TypeScript compiler already installed in the AIwebsite app.

## Network

Local imports can call `http://localhost:3000`. For any other app URL, add that exact origin to `networkAccess.allowedDomains` in `manifest.json` and import the manifest again. Image bytes are downloaded by the app, which rejects private and non-HTTPS URLs.

## Signing secret

The dashboard signs export tokens with `FIGMA_EXPORT_SECRET`, or with `N8N_WEBHOOK_HMAC_SECRET` when the Figma secret is unset. No database migration is required.
