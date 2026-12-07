/**
 * Replace/create AIWP workflows on live n8n from n8n/workflows-bound/.
 *
 * Usage:
 *   set N8N_BASE_URL=https://n8n.bestechvision.com
 *   set N8N_API_KEY=...   (from Settings → n8n API)
 *   node n8n/scripts/replace-live-workflows.mjs
 *
 * Optional: N8N_PROJECT_ID
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const boundDir = path.join(__dirname, "..", "workflows-bound");
const baseUrl = (process.env.N8N_BASE_URL || "https://n8n.bestechvision.com").replace(
  /\/$/,
  "",
);
const apiKey = process.env.N8N_API_KEY || "";
const projectId = process.env.N8N_PROJECT_ID || "";

if (!apiKey) {
  console.error("Missing N8N_API_KEY. Create one in n8n → Settings → n8n API.");
  process.exit(1);
}
if (!fs.existsSync(boundDir)) {
  console.error("Missing n8n/workflows-bound/. Run: node n8n/scripts/bind-live-secrets.mjs");
  process.exit(1);
}

const headers = {
  "content-type": "application/json",
  "X-N8N-API-KEY": apiKey,
};

async function api(method, pathname, body) {
  const res = await fetch(`${baseUrl}${pathname}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text };
  }
  if (!res.ok) {
    const err = new Error(`${method} ${pathname} → ${res.status}`);
    err.status = res.status;
    err.body = json;
    throw err;
  }
  return json;
}

function sanitizeWorkflowPayload(wf) {
  // n8n Public API rejects read-only / extra fields (additionalProperties: false).
  // Allowed write fields: name, nodes, connections, settings, staticData, pinData, description, nodeGroups, parentFolderId
  const settings = wf.settings && typeof wf.settings === "object" ? { ...wf.settings } : {};
  // Drop fields some versions reject inside settings
  delete settings.errorWorkflow;
  delete settings.callerPolicy;
  delete settings.executionTimeout;
  delete settings.timezone;

  return {
    name: wf.name,
    nodes: wf.nodes,
    connections: wf.connections || {},
    settings: Object.keys(settings).length ? settings : { executionOrder: "v1" },
    ...(wf.staticData != null ? { staticData: wf.staticData } : {}),
    ...(wf.pinData != null ? { pinData: wf.pinData } : {}),
  };
}

const files = fs
  .readdirSync(boundDir)
  .filter((f) => f.endsWith(".json"))
  .sort();

console.log(`Listing existing workflows on ${baseUrl} ...`);
const listed = await api("GET", "/api/v1/workflows?limit=250");
const existing = Array.isArray(listed.data) ? listed.data : listed;
const byName = new Map(
  (existing || []).map((w) => [String(w.name || "").trim(), w]),
);
console.log(`Found ${byName.size} existing workflows.`);

const results = [];
for (const file of files) {
  const raw = JSON.parse(fs.readFileSync(path.join(boundDir, file), "utf8"));
  const name = String(raw.name || "").trim();
  if (!name) {
    results.push({ file, status: "skip", reason: "no name" });
    continue;
  }

  const payload = sanitizeWorkflowPayload(raw);
  const match = byName.get(name);
  try {
    let id;
    if (match?.id) {
      if (match.isArchived) {
        await api("POST", `/api/v1/workflows/${match.id}/unarchive`);
      }
      const updated = await api("PUT", `/api/v1/workflows/${match.id}`, payload);
      id = updated.id || match.id;
      results.push({ file, name, status: "updated", id });
      console.log(`UPDATED  ${name}`);
    } else {
      const created = await api("POST", "/api/v1/workflows", payload);
      id = created.id;
      results.push({ file, name, status: "created", id });
      console.log(`CREATED  ${name}`);
    }

    // Activate if API allows (optional — published workflows may already be live)
    try {
      await api("POST", `/api/v1/workflows/${id}/activate`);
      results[results.length - 1].activated = true;
    } catch {
      results[results.length - 1].activated = false;
    }
  } catch (e) {
    results.push({
      file,
      name,
      status: "error",
      error: e.message,
      detail: e.body,
    });
    console.error(
      `ERROR   ${name}: ${e.message}${e.body?.message ? ` (${e.body.message})` : ""}`,
    );
  }
}

const out = path.join(__dirname, "replace-live-workflows-report.json");
fs.writeFileSync(
  out,
  JSON.stringify(
    {
      at: new Date().toISOString(),
      baseUrl,
      totals: {
        files: files.length,
        updated: results.filter((r) => r.status === "updated").length,
        created: results.filter((r) => r.status === "created").length,
        error: results.filter((r) => r.status === "error").length,
      },
      results,
    },
    null,
    2,
  ),
);
console.log(`Report: ${out}`);
