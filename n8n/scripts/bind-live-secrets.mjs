/**
 * Build importable workflow JSON with live HMAC + callback URL.
 * Output: n8n/workflows-bound/ (gitignored — do not commit).
 *
 * Usage:
 *   node n8n/scripts/bind-live-secrets.mjs
 * Reads N8N_WEBHOOK_HMAC_SECRET from env or .env.local
 * Optional: AIWP_CALLBACK_URL or AIWP_CALLBACK_BASE_URL
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, "..", "..");
const srcDir = path.join(__dirname, "..", "workflows");
const outDir = path.join(__dirname, "..", "workflows-bound");

function loadEnvLocal() {
  const envPath = path.join(root, ".env.local");
  if (!fs.existsSync(envPath)) return {};
  const out = {};
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq < 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    out[key] = val;
  }
  return out;
}

const fileEnv = loadEnvLocal();
const secret =
  process.env.N8N_WEBHOOK_HMAC_SECRET || fileEnv.N8N_WEBHOOK_HMAC_SECRET || "";
const callbackUrl = (
  process.env.AIWP_CALLBACK_URL ||
  fileEnv.AIWP_CALLBACK_URL ||
  (process.env.AIWP_CALLBACK_BASE_URL ||
    fileEnv.AIWP_CALLBACK_BASE_URL ||
    fileEnv.NEXT_PUBLIC_APP_URL ||
    "") + "/api/webhooks/n8n/callback"
)
  .replace(/\s+$/, "")
  .replace(/([^:]\/)\/+/g, "$1");
const driveCredentialId =
  process.env.AIWP_GOOGLE_DRIVE_OAUTH_CREDENTIAL_ID ||
  fileEnv.AIWP_GOOGLE_DRIVE_OAUTH_CREDENTIAL_ID ||
  "";
const zoomCredentialId =
  process.env.AIWP_ZOOM_OAUTH_CREDENTIAL_ID ||
  fileEnv.AIWP_ZOOM_OAUTH_CREDENTIAL_ID ||
  "";

if (!secret || secret.length < 16) {
  console.error(
    "Missing N8N_WEBHOOK_HMAC_SECRET (env or .env.local). Refusing to bind.",
  );
  process.exit(1);
}
if (!callbackUrl.startsWith("http")) {
  console.error("Missing callback URL. Set AIWP_CALLBACK_URL or NEXT_PUBLIC_APP_URL.");
  process.exit(1);
}

const PLACEHOLDER = "PASTE_SAME_SECRET_AS_N8N_WEBHOOK_HMAC_SECRET";
const SECRET_ASSIGN = `const secret = '${PLACEHOLDER}'`;
const SECRET_ASSIGN_BOUND = `const secret = '${secret}'`;
const CALLBACK_EXPR =
  "={{ $env.AIWP_CALLBACK_BASE_URL }}/api/webhooks/n8n/callback";
// Any previously hardcoded ngrok/local callback → preferred live callback
const CALLBACK_URL_RE =
  /https?:\/\/[^"'\s]+\/api\/webhooks\/n8n\/callback/g;

fs.mkdirSync(outDir, { recursive: true });
// wipe previous bound exports
for (const f of fs.readdirSync(outDir)) {
  if (f.endsWith(".json")) fs.unlinkSync(path.join(outDir, f));
}

let files = 0;
let secretSubs = 0;
let callbackSubs = 0;
let driveCredSubs = 0;
let zoomCredSubs = 0;

for (const file of fs.readdirSync(srcDir).filter((f) => f.endsWith(".json"))) {
  let raw = fs.readFileSync(path.join(srcDir, file), "utf8");

  // Only replace the assignment — never the guard that checks for PASTE_SAME_SECRET
  const beforeSecret = raw.split(SECRET_ASSIGN).length - 1;
  raw = raw.split(SECRET_ASSIGN).join(SECRET_ASSIGN_BOUND);

  const beforeCbExpr = raw.split(CALLBACK_EXPR).length - 1;
  raw = raw.split(CALLBACK_EXPR).join(callbackUrl);

  const beforeCbUrl = (raw.match(CALLBACK_URL_RE) || []).length;
  raw = raw.replace(CALLBACK_URL_RE, callbackUrl);
  const afterCbUrl = (raw.match(CALLBACK_URL_RE) || []).length;

  let driveHits = 0;
  if (driveCredentialId) {
    driveHits = raw.split("GOOGLE_DRIVE_OAUTH_CREDENTIAL_ID").length - 1;
    raw = raw.split("GOOGLE_DRIVE_OAUTH_CREDENTIAL_ID").join(driveCredentialId);
  }

  let zoomHits = 0;
  if (zoomCredentialId) {
    zoomHits = raw.split("ZOOM_OAUTH_CREDENTIAL_ID").length - 1;
    raw = raw.split("ZOOM_OAUTH_CREDENTIAL_ID").join(zoomCredentialId);
  }

  fs.writeFileSync(path.join(outDir, file), raw);
  files += 1;
  secretSubs += beforeSecret;
  callbackSubs += beforeCbExpr + Math.max(0, beforeCbUrl - afterCbUrl + (raw.includes(callbackUrl) ? 1 : 0));
  driveCredSubs += driveHits;
  zoomCredSubs += zoomHits;
}

const readme = `# Bound workflows (DO NOT COMMIT)

Generated: ${new Date().toISOString()}
Callback: ${callbackUrl}
HMAC: bound from N8N_WEBHOOK_HMAC_SECRET (${secret.length} chars) — value not written here.
Google Drive OAuth credential ID: ${driveCredentialId ? "bound" : "PLACEHOLDER (set AIWP_GOOGLE_DRIVE_OAUTH_CREDENTIAL_ID)"}
Zoom OAuth credential ID: ${zoomCredentialId ? "bound" : "PLACEHOLDER (set AIWP_ZOOM_OAUTH_CREDENTIAL_ID)"}

Import these JSON files into n8n, then Publish.
This folder is gitignored.
`;
fs.writeFileSync(path.join(outDir, "README.md"), readme);

console.log(
  JSON.stringify(
    {
      outDir: "n8n/workflows-bound",
      files,
      secretReplacements: secretSubs,
      driveCredentialReplacements: driveCredSubs,
      driveCredentialBound: Boolean(driveCredentialId),
      zoomCredentialReplacements: zoomCredSubs,
      zoomCredentialBound: Boolean(zoomCredentialId),
      callbackUrl,
      note: "Import from n8n/workflows-bound into live n8n. Do not commit this folder.",
    },
    null,
    2,
  ),
);
