/**
 * Enable Google Meet transcript fetch for live verification:
 * 1) Flip GOOGLE_MEET_TRANSCRIPTS_BOUND in tracked 09
 * 2) bind-live-secrets
 * 3) PUT+activate workflow on live n8n (needs N8N_API_KEY)
 *
 * Usage:
 *   set N8N_API_KEY=...
 *   node n8n/scripts/enable-meet-transcripts-live.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, "..", "..");
const wfPath = path.join(root, "n8n", "workflows", "09-google-meet-transcript.json");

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
const base = (
  process.env.N8N_BASE_URL ||
  fileEnv.N8N_BASE_URL ||
  "https://n8n.bestechvision.com"
).replace(/\/$/, "");
const key = process.env.N8N_API_KEY || fileEnv.N8N_API_KEY || "";

const wf = JSON.parse(fs.readFileSync(wfPath, "utf8"));
const guard = wf.nodes.find((n) => n.name === "Guard Not Configured");
if (!guard?.parameters?.jsCode) {
  console.error("Guard node missing");
  process.exit(1);
}
guard.parameters.jsCode = guard.parameters.jsCode.replace(
  /GOOGLE_MEET_TRANSCRIPTS_BOUND = '(false|true)'/,
  "GOOGLE_MEET_TRANSCRIPTS_BOUND = 'true'",
);
const note = wf.nodes.find((n) => n.name === "Notes");
if (note?.parameters) {
  note.parameters.content =
    "## Google Meet Transcripts\nSearches Drive for Meet/Gemini transcript Docs, exports text, callbacks Next.js.\nGOOGLE_MEET_TRANSCRIPTS_BOUND=true (live verification).\nNo transcript Doc → auto_fetch_status=unavailable.\nAgency confirmed participants may be transcribed.";
}
fs.writeFileSync(wfPath, JSON.stringify(wf, null, 2) + "\n");
console.log("Tracked 09: GOOGLE_MEET_TRANSCRIPTS_BOUND=true");

const bind = spawnSync(
  process.execPath,
  [path.join("n8n", "scripts", "bind-live-secrets.mjs")],
  { cwd: root, stdio: "inherit", env: process.env },
);
if (bind.status !== 0) process.exit(bind.status ?? 1);

const boundPath = path.join(
  root,
  "n8n",
  "workflows-bound",
  "09-google-meet-transcript.json",
);
const bound = JSON.parse(fs.readFileSync(boundPath, "utf8"));
const boundGuard =
  bound.nodes.find((n) => n.name === "Guard Not Configured")?.parameters
    ?.jsCode || "";
if (!boundGuard.includes("GOOGLE_MEET_TRANSCRIPTS_BOUND = 'true'")) {
  console.error("Bound pack still false — abort");
  process.exit(1);
}

if (!key) {
  console.log("");
  console.log("Bound pack ready with BOUND=true.");
  console.log("Missing N8N_API_KEY — add to .env.local or set in shell, then re-run:");
  console.log("  node n8n/scripts/enable-meet-transcripts-live.mjs");
  process.exit(2);
}

const headers = {
  "content-type": "application/json",
  "X-N8N-API-KEY": key,
};

async function api(method, pathname, body) {
  const res = await fetch(`${base}${pathname}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text };
  }
  if (!res.ok) {
    const err = new Error(`${method} ${pathname} → ${res.status}`);
    err.body = json;
    throw err;
  }
  return json;
}

function sanitize(w) {
  const settings =
    w.settings && typeof w.settings === "object" ? { ...w.settings } : {};
  delete settings.errorWorkflow;
  delete settings.callerPolicy;
  delete settings.executionTimeout;
  delete settings.timezone;
  return {
    name: w.name,
    nodes: w.nodes,
    connections: w.connections || {},
    settings: Object.keys(settings).length ? settings : { executionOrder: "v1" },
  };
}

const listed = await api("GET", "/api/v1/workflows?limit=250");
const match = (listed.data || listed).find(
  (w) => w.name === "AIWP 09 Google Meet Transcript",
);
if (!match?.id) {
  console.error("Workflow 09 missing on live n8n");
  process.exit(1);
}
await api("PUT", `/api/v1/workflows/${match.id}`, sanitize(bound));
await api("POST", `/api/v1/workflows/${match.id}/activate`);
console.log("LIVE UPDATED+ACTIVATED", match.id, "BOUND=true");
console.log(
  "Next: hold Meet with Gemini notes/transcript on, then Fetch for meeting uzp-pfwk-npx.",
);
