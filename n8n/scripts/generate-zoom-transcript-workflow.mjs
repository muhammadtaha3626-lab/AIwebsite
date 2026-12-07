import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const workflows = path.join(root, "workflows");
const zoomOld = JSON.parse(
  fs.readFileSync(path.join(workflows, "10-zoom-transcript.json"), "utf8"),
);
const signCode = zoomOld.nodes.find(
  (n) => n.name === "Sign Callback Next.js",
).parameters.jsCode;
const callbackCode = zoomOld.nodes.find(
  (n) => n.name === "Callback Next.js",
).parameters.jsCode;

const guardCode = `const root = $input.first().json;
const body = root.body || root;
const required = ['event_id','event_type','schema_version','correlation_id','idempotency_key','timestamp','payload'];
for (const key of required) {
  if (body[key] === undefined || body[key] === null || body[key] === '') {
    throw new Error('Missing envelope field: ' + key);
  }
}
if (body.schema_version !== '1.0.0') throw new Error('Unsupported schema_version');
if (body.event_type !== 'transcript.provider.zoom') throw new Error('Unexpected event_type');
const payload = body.payload || {};
if (!payload.meeting_id) throw new Error('payload.meeting_id required');
// Flip to true only after Zoom cloud recording/transcript retrieval is live-verified.
const ZOOM_TRANSCRIPTS_BOUND = 'false';
const bound = ZOOM_TRANSCRIPTS_BOUND === 'true';
if (!bound) {
  return [{ json: {
    envelope: body,
    blocked: true,
    reason: 'Zoom automatic transcripts not_configured — verify Zoom account plan, cloud recording/transcript permissions, and participant consent before enabling.',
    response: {
      accepted: true,
      blocked: true,
      provider: 'zoom',
      reason: 'Zoom automatic transcripts not_configured — verify Zoom account plan, cloud recording/transcript permissions, and participant consent before enabling.',
    },
  }}];
}
return [{ json: {
  envelope: body,
  blocked: false,
  response: { accepted: true, blocked: false, provider: 'zoom' },
}}];`;

const prepareCode = `const item = $input.first().json;
if (item.blocked) return [{ json: item }];
const envelope = item.envelope;
const p = envelope.payload || {};
const externalId = p.external_meeting_id ? String(p.external_meeting_id) : null;
if (!externalId) {
  return [{ json: {
    ...item,
    listReady: false,
    reason: 'Missing external_meeting_id for Zoom recordings lookup.',
  }}];
}
// Zoom meeting id (numeric) works as path segment; UUID with / needs double-encoding.
const meetingPathId = encodeURIComponent(encodeURIComponent(externalId));
return [{ json: {
  ...item,
  listReady: true,
  externalId,
  meetingPathId,
}}];`;

const decideCode = `const prep = $('Prepare Zoom Lookup').first().json;
const envelope = prep.envelope;
if (!prep.listReady) {
  return [{ json: {
    envelope,
    found: false,
    reason: prep.reason || 'Zoom lookup not ready',
  }}];
}
const listing = $input.first().json || {};
if (listing.code === 404 || listing.status === false) {
  return [{ json: {
    envelope,
    found: false,
    reason: 'No Zoom cloud recording found yet. Wait until the meeting ends and recording/transcript finishes processing, then Fetch again.',
  }}];
}
const files = Array.isArray(listing.recording_files) ? listing.recording_files : [];
const preferred =
  files.find((f) => String(f.file_type || '').toUpperCase() === 'TRANSCRIPT') ||
  files.find((f) => String(f.file_extension || '').toLowerCase() === 'vtt') ||
  files.find((f) => /transcript/i.test(f.file_type || f.file_extension || '')) ||
  null;
if (!preferred?.download_url) {
  return [{ json: {
    envelope,
    found: false,
    reason: 'Zoom recording exists but no transcript/VTT file yet. Enable audio transcript for cloud recordings, then Fetch again.',
  }}];
}
const extRaw = preferred.file_extension || 'vtt';
const ext = String(extRaw).startsWith('.') ? String(extRaw) : '.' + String(extRaw);
const base = preferred.file_name || preferred.id || 'zoom-transcript';
const fileName = String(base).includes('.') ? String(base) : String(base) + ext;
return [{ json: {
  envelope,
  found: true,
  downloadUrl: preferred.download_url,
  fileName,
  fileType: preferred.file_type || null,
  recordingId: preferred.id || null,
}}];`;

const assembleCode = `const guard = $('Guard Not Configured').first().json;
const envelope = guard.envelope;
const timestamp = new Date().toISOString();
const meetingId = envelope.payload?.meeting_id || null;

if (guard.blocked) {
  return [{ json: {
    event_id: envelope.event_id,
    event_type: 'transcript.provider.zoom',
    schema_version: '1.0.0',
    client_id: envelope.client_id ?? null,
    project_id: envelope.project_id ?? null,
    correlation_id: envelope.correlation_id,
    idempotency_key: envelope.idempotency_key,
    timestamp,
    status: 'failed',
    n8n_execution_id: $execution.id,
    error: { code: 'NOT_CONFIGURED', message: guard.reason },
    result: {
      meeting_id: meetingId,
      provider: 'zoom',
      auto_fetch_status: 'not_configured',
      note: guard.reason,
    },
  }}];
}

let decided;
try {
  decided = $('Decide Recording Hit').first().json;
} catch (e) {
  decided = $input.first().json;
}
if (!decided?.found) {
  return [{ json: {
    event_id: envelope.event_id,
    event_type: 'transcript.provider.zoom',
    schema_version: '1.0.0',
    client_id: envelope.client_id ?? null,
    project_id: envelope.project_id ?? null,
    correlation_id: envelope.correlation_id,
    idempotency_key: envelope.idempotency_key,
    timestamp,
    status: 'failed',
    n8n_execution_id: $execution.id,
    error: { code: 'NOT_AVAILABLE', message: decided.reason },
    result: {
      meeting_id: meetingId,
      provider: 'zoom',
      auto_fetch_status: 'unavailable',
      note: decided.reason,
    },
  }}];
}

const exported = $input.first().json;
let text = '';
if (typeof exported === 'string') text = exported;
else if (exported?.data !== undefined) text = String(exported.data);
else if (exported?.body !== undefined) text = String(exported.body);
else text = String(exported || '');
text = text.trim();
if (!text) {
  return [{ json: {
    event_id: envelope.event_id,
    event_type: 'transcript.provider.zoom',
    schema_version: '1.0.0',
    client_id: envelope.client_id ?? null,
    project_id: envelope.project_id ?? null,
    correlation_id: envelope.correlation_id,
    idempotency_key: envelope.idempotency_key,
    timestamp,
    status: 'failed',
    n8n_execution_id: $execution.id,
    error: { code: 'NOT_AVAILABLE', message: 'Zoom transcript download was empty' },
    result: {
      meeting_id: meetingId,
      provider: 'zoom',
      auto_fetch_status: 'unavailable',
      note: 'Transcript file found but download was empty',
    },
  }}];
}

return [{ json: {
  event_id: envelope.event_id,
  event_type: 'transcript.provider.zoom',
  schema_version: '1.0.0',
  client_id: envelope.client_id ?? null,
  project_id: envelope.project_id ?? null,
  correlation_id: envelope.correlation_id,
  idempotency_key: envelope.idempotency_key,
  timestamp,
  status: 'succeeded',
  n8n_execution_id: $execution.id,
  error: null,
  result: {
    meeting_id: meetingId,
    provider: 'zoom',
    auto_fetch_status: 'succeeded',
    file_name: decided.fileName,
    drive_file_id: null,
    transcript_text: text.slice(0, 500000),
    extracted_text_preview: text.slice(0, 2000),
    note: 'Fetched Zoom cloud recording transcript',
  },
}}];`;

const wf = {
  name: "AIWP 10 Zoom Transcript",
  active: false,
  isArchived: false,
  nodes: [
    {
      id: "e9200000-0000-4000-8000-000000000001",
      name: "Webhook",
      type: "n8n-nodes-base.webhook",
      typeVersion: 2,
      position: [0, 0],
      webhookId: "e9200000-0000-4000-8000-0000000000f2",
      parameters: {
        httpMethod: "POST",
        path: "aiwp/zoom-transcript",
        responseMode: "responseNode",
        options: {},
      },
    },
    {
      id: "e9200000-0000-4000-8000-000000000002",
      name: "Guard Not Configured",
      type: "n8n-nodes-base.code",
      typeVersion: 2,
      position: [240, 0],
      parameters: { jsCode: guardCode },
    },
    {
      id: "e9200000-0000-4000-8000-000000000003",
      name: "Respond Accepted",
      type: "n8n-nodes-base.respondToWebhook",
      typeVersion: 1.1,
      position: [500, -160],
      parameters: {
        respondWith: "json",
        responseBody:
          "={{ Object.assign({}, $json.response || { accepted: true, blocked: $json.blocked, provider: 'zoom' }, { executionId: $execution.id }) }}",
        options: {},
      },
    },
    {
      id: "e9200000-0000-4000-8000-00000000000a",
      name: "IF Bound",
      type: "n8n-nodes-base.if",
      typeVersion: 2,
      position: [500, 120],
      parameters: {
        conditions: {
          options: {
            caseSensitive: true,
            leftValue: "",
            typeValidation: "strict",
          },
          conditions: [
            {
              id: "blocked",
              leftValue: "={{ $json.blocked }}",
              rightValue: true,
              operator: { type: "boolean", operation: "true" },
            },
          ],
          combinator: "and",
        },
      },
    },
    {
      id: "e9200000-0000-4000-8000-00000000000b",
      name: "Prepare Zoom Lookup",
      type: "n8n-nodes-base.code",
      typeVersion: 2,
      position: [740, 220],
      parameters: { jsCode: prepareCode },
    },
    {
      id: "e9200000-0000-4000-8000-00000000000b2",
      name: "IF Lookup Ready",
      type: "n8n-nodes-base.if",
      typeVersion: 2,
      position: [900, 220],
      parameters: {
        conditions: {
          options: {
            caseSensitive: true,
            leftValue: "",
            typeValidation: "strict",
          },
          conditions: [
            {
              id: "listReady",
              leftValue: "={{ $json.listReady }}",
              rightValue: true,
              operator: { type: "boolean", operation: "true" },
            },
          ],
          combinator: "and",
        },
      },
    },
    {
      id: "e9200000-0000-4000-8000-00000000000b3",
      name: "Mark Lookup Missing",
      type: "n8n-nodes-base.code",
      typeVersion: 2,
      position: [1100, 360],
      parameters: {
        jsCode: `const item = $input.first().json;
return [{ json: {
  envelope: item.envelope,
  found: false,
  reason: item.reason || 'Missing external_meeting_id for Zoom recordings lookup.',
}}];`,
      },
    },
    {
      id: "e9200000-0000-4000-8000-00000000000c",
      name: "List Zoom Recordings",
      type: "n8n-nodes-base.httpRequest",
      typeVersion: 4.2,
      position: [1100, 120],
      parameters: {
        method: "GET",
        url: "=https://api.zoom.us/v2/meetings/{{ $json.meetingPathId }}/recordings",
        authentication: "predefinedCredentialType",
        nodeCredentialType: "zoomOAuth2Api",
        options: {
          timeout: 30000,
          response: { response: { neverError: true } },
        },
      },
      credentials: {
        zoomOAuth2Api: { id: "oLXqvizFbBC1RNsX", name: "Zoom account" },
      },
    },
    {
      id: "e9200000-0000-4000-8000-00000000000d",
      name: "Decide Recording Hit",
      type: "n8n-nodes-base.code",
      typeVersion: 2,
      position: [1340, 120],
      parameters: { jsCode: decideCode },
    },
    {
      id: "e9200000-0000-4000-8000-00000000000e",
      name: "IF File Found",
      type: "n8n-nodes-base.if",
      typeVersion: 2,
      position: [1580, 120],
      parameters: {
        conditions: {
          options: {
            caseSensitive: true,
            leftValue: "",
            typeValidation: "strict",
          },
          conditions: [
            {
              id: "found",
              leftValue: "={{ $json.found }}",
              rightValue: true,
              operator: { type: "boolean", operation: "true" },
            },
          ],
          combinator: "and",
        },
      },
    },
    {
      id: "e9200000-0000-4000-8000-00000000000f",
      name: "Download Transcript",
      type: "n8n-nodes-base.httpRequest",
      typeVersion: 4.2,
      position: [1820, 40],
      parameters: {
        method: "GET",
        url: "={{ $json.downloadUrl }}",
        authentication: "predefinedCredentialType",
        nodeCredentialType: "zoomOAuth2Api",
        options: {
          timeout: 60000,
          response: {
            response: { neverError: true, responseFormat: "text" },
          },
        },
      },
      credentials: {
        zoomOAuth2Api: { id: "oLXqvizFbBC1RNsX", name: "Zoom account" },
      },
    },
    {
      id: "e9200000-0000-4000-8000-000000000004",
      name: "Assemble Callback",
      type: "n8n-nodes-base.code",
      typeVersion: 2,
      position: [2060, 220],
      parameters: { jsCode: assembleCode },
    },
    {
      id: "e9200000-0000-4000-8000-000000000005-sign",
      name: "Sign Callback Next.js",
      type: "n8n-nodes-base.code",
      typeVersion: 2,
      position: [2300, 220],
      parameters: { jsCode: signCode },
      notesInFlow: true,
      notes:
        "HMAC-SHA256 hex over `${timestamp}.${rawBody}` in plain JavaScript. Paste N8N_WEBHOOK_HMAC_SECRET into the secret constant in this node. This sandbox has no Web Crypto and blocks $env.",
    },
    {
      id: "e9200000-0000-4000-8000-000000000005",
      name: "Callback Next.js",
      type: "n8n-nodes-base.code",
      typeVersion: 2,
      position: [2540, 220],
      parameters: { jsCode: callbackCode },
      notesInFlow: true,
      notes:
        "POST exact rawBody via helpers.httpRequest (HTTP Request node mangled body / false Authorization failed).",
    },
    {
      id: "e9200000-0000-4000-8000-000000000006",
      name: "Notes",
      type: "n8n-nodes-base.stickyNote",
      typeVersion: 1,
      position: [-40, -280],
      parameters: {
        content:
          "## Zoom Transcripts\nLists cloud recordings, downloads TRANSCRIPT/VTT, callbacks Next.js.\nSet ZOOM_TRANSCRIPTS_BOUND=true after a live path check.\nNo artifact → auto_fetch_status=unavailable.\nConsent required before enabling. Drive client folder upload happens in Next.js ingest.",
        height: 260,
        width: 420,
      },
    },
  ],
  connections: {
    Webhook: {
      main: [[{ node: "Guard Not Configured", type: "main", index: 0 }]],
    },
    "Guard Not Configured": {
      main: [
        [
          { node: "Respond Accepted", type: "main", index: 0 },
          { node: "IF Bound", type: "main", index: 0 },
        ],
      ],
    },
    "IF Bound": {
      main: [
        [{ node: "Assemble Callback", type: "main", index: 0 }],
        [{ node: "Prepare Zoom Lookup", type: "main", index: 0 }],
      ],
    },
    "Prepare Zoom Lookup": {
      main: [[{ node: "IF Lookup Ready", type: "main", index: 0 }]],
    },
    "IF Lookup Ready": {
      main: [
        [{ node: "List Zoom Recordings", type: "main", index: 0 }],
        [{ node: "Mark Lookup Missing", type: "main", index: 0 }],
      ],
    },
    "Mark Lookup Missing": {
      main: [[{ node: "Assemble Callback", type: "main", index: 0 }]],
    },
    "List Zoom Recordings": {
      main: [[{ node: "Decide Recording Hit", type: "main", index: 0 }]],
    },
    "Decide Recording Hit": {
      main: [[{ node: "IF File Found", type: "main", index: 0 }]],
    },
    "IF File Found": {
      main: [
        [{ node: "Download Transcript", type: "main", index: 0 }],
        [{ node: "Assemble Callback", type: "main", index: 0 }],
      ],
    },
    "Download Transcript": {
      main: [[{ node: "Assemble Callback", type: "main", index: 0 }]],
    },
    "Assemble Callback": {
      main: [[{ node: "Sign Callback Next.js", type: "main", index: 0 }]],
    },
    "Sign Callback Next.js": {
      main: [[{ node: "Callback Next.js", type: "main", index: 0 }]],
    },
  },
  settings: { executionOrder: "v1" },
  meta: {
    aiwp: {
      workflowKey: "10-zoom-transcript",
      schemaVersion: "1.0.0",
      targetN8nVersion: "1.72.x",
      webhookPath: "aiwp/zoom-transcript",
      dependsOn: ["00-error-handler"],
      disabledUntilConfigured: true,
    },
  },
  tags: [{ name: "aiwp-transcripts" }],
};

fs.writeFileSync(
  path.join(workflows, "10-zoom-transcript.json"),
  JSON.stringify(wf, null, 2) + "\n",
);
console.log("wrote 10-zoom-transcript.json nodes=", wf.nodes.length);
