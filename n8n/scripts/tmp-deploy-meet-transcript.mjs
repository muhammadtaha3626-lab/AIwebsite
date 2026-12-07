/**
 * Deploy repo workflow 09 (Drive search graph) to live n8n.
 * Does NOT flip GOOGLE_MEET_TRANSCRIPTS_BOUND — stays false until a real
 * Meet transcript retrieval + consent are confirmed.
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const base = (process.env.N8N_BASE_URL || "https://n8n.bestechvision.com").replace(
  /\/$/,
  "",
);
const key = process.env.N8N_API_KEY;
if (!key) {
  console.error("Missing N8N_API_KEY");
  process.exit(1);
}

spawnSync(
  process.execPath,
  [path.join("n8n", "scripts", "build-meet-transcript-workflow.mjs")],
  {
    stdio: "inherit",
    env: {
      ...process.env,
      AIWP_GOOGLE_DRIVE_OAUTH_CREDENTIAL_ID:
        process.env.AIWP_GOOGLE_DRIVE_OAUTH_CREDENTIAL_ID || "eo6LLunBSAz0exP7",
    },
  },
);
spawnSync(process.execPath, [path.join("n8n", "scripts", "bind-live-secrets.mjs")], {
  stdio: "inherit",
  env: process.env,
});

const boundPath = path.join(
  "n8n",
  "workflows-bound",
  "09-google-meet-transcript.json",
);
const raw = fs.readFileSync(boundPath, "utf8");
const wf = JSON.parse(raw);
const guard =
  wf.nodes.find((n) => n.name === "Guard Not Configured")?.parameters?.jsCode ||
  "";
if (!guard.includes("GOOGLE_MEET_TRANSCRIPTS_BOUND = 'false'")) {
  console.error("Refusing deploy: BOUND must remain false until live verified");
  process.exit(1);
}
console.log({
  boundFalse: true,
  hasSearch: wf.nodes.some((n) => n.name === "Search Drive Transcripts"),
  driveCred: wf.nodes.find((n) => n.name === "Search Drive Transcripts")
    ?.credentials?.googleDriveOAuth2Api?.id,
});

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
  console.error("Workflow 09 missing");
  process.exit(1);
}
await api("PUT", `/api/v1/workflows/${match.id}`, sanitize(wf));
await api("POST", `/api/v1/workflows/${match.id}/activate`);
console.log("UPDATED+ACTIVATED", match.id, "BOUND=false");
