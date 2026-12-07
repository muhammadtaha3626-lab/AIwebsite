/**
 * Rebuild AIWP 09 Google Meet Transcript with live Drive search + export.
 * Uses Google Drive OAuth (eo6LLun…) to find Meet transcript Docs and export text.
 * Flip GOOGLE_MEET_TRANSCRIPTS_BOUND only in bound pack after a live path check.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, "..");
const signCode = fs.readFileSync(
  path.join(root, "docs", "SIGN_CALLBACK_CODE.js"),
  "utf8",
);

const CALLBACK_URL =
  "https://hurled-gerbil-promptly.ngrok-free.dev/api/webhooks/n8n/callback";
const driveCredId =
  process.env.AIWP_GOOGLE_DRIVE_OAUTH_CREDENTIAL_ID || "eo6LLunBSAz0exP7";

const callbackCode = `const item = $input.first().json;
const rawBody = item.rawBody;
if (!rawBody || !item.signature || !item.timestamp) {
  throw new Error('Missing rawBody/signature/timestamp for callback');
}
const url = '${CALLBACK_URL}';
const response = await this.helpers.httpRequest({
  method: 'POST',
  url,
  headers: {
    'content-type': 'application/json',
    'x-aiwp-timestamp': item.timestamp,
    'x-aiwp-correlation-id': item.correlation_id || '',
    'x-aiwp-signature': item.signature,
    'ngrok-skip-browser-warning': 'true',
  },
  body: rawBody,
  returnFullResponse: true,
  ignoreHttpStatusErrors: true,
});
const statusCode = response.statusCode || response.status || 0;
const body =
  typeof response.body === 'string'
    ? response.body
    : JSON.stringify(response.body ?? {});
if (statusCode < 200 || statusCode >= 300) {
  throw new Error(
    'Callback failed HTTP ' + statusCode + ': ' + String(body).slice(0, 300),
  );
}
return [{ json: { callback_status_code: statusCode, callback_ok: true } }];
`;

const validate = `const root = $input.first().json;
const body = root.body || root;
const required = ['event_id','event_type','schema_version','correlation_id','idempotency_key','timestamp','payload'];
for (const key of required) {
  if (body[key] === undefined || body[key] === null || body[key] === '') {
    throw new Error('Missing envelope field: ' + key);
  }
}
if (body.schema_version !== '1.0.0') throw new Error('Unsupported schema_version');
if (body.event_type !== 'transcript.provider.google_meet') throw new Error('Unexpected event_type');
const payload = body.payload || {};
if (!payload.meeting_id) throw new Error('payload.meeting_id required');
// Flip to true only after Drive/Meet retrieval path is live-verified.
const GOOGLE_MEET_TRANSCRIPTS_BOUND = 'false';
const bound = GOOGLE_MEET_TRANSCRIPTS_BOUND === 'true';
if (!bound) {
  return [{ json: {
    envelope: body,
    blocked: true,
    reason: 'Google Meet automatic transcripts not_configured — verify Meet transcription, Drive access, and participant consent before enabling.',
    response: {
      accepted: true,
      blocked: true,
      provider: 'google_meet',
      reason: 'Google Meet automatic transcripts not_configured — verify Meet transcription, Drive access, and participant consent before enabling.',
    },
  }}];
}
return [{ json: {
  envelope: body,
  blocked: false,
  response: { accepted: true, blocked: false, provider: 'google_meet' },
}}];`;

const prepare = `const item = $input.first().json;
if (item.blocked) return [{ json: item }];
const envelope = item.envelope;
const p = envelope.payload || {};
const join = String(p.join_url || '');
const codeMatch = join.match(/meet\\.google\\.com\\/([a-z0-9-]+)/i);
const meetingCode = codeMatch ? codeMatch[1] : null;
const externalId = p.external_meeting_id ? String(p.external_meeting_id) : null;
const title = p.title ? String(p.title).replace(/'/g, '\\\\'') : '';
const clauses = ["mimeType = 'application/vnd.google-apps.document'", 'trashed = false'];
const nameBits = [];
if (meetingCode) nameBits.push("name contains '" + meetingCode + "'");
if (meetingCode) nameBits.push("fullText contains '" + meetingCode + "'");
nameBits.push("name contains 'Transcript'");
nameBits.push("name contains 'Notes by Gemini'");
if (title) nameBits.push("name contains '" + title.slice(0, 40) + "'");
clauses.push('(' + nameBits.join(' or ') + ')');
const q = clauses.join(' and ');
return [{ json: {
  ...item,
  meetingCode,
  externalId,
  driveQuery: q,
}}];`;

const decide = `const prep = $('Prepare Search').first().json;
const envelope = prep.envelope;
const search = $input.first().json || {};
const files = Array.isArray(search.files) ? search.files : [];
const preferred = files.find((f) => /transcript/i.test(f.name || '')) || files[0] || null;
if (!preferred?.id) {
  return [{ json: {
    envelope,
    found: false,
    reason: 'No Google Meet transcript Doc found in Drive yet. Enable transcription for the meeting, wait until it ends and Gemini/Meet writes the Doc, then Fetch again.',
  }}];
}
return [{ json: {
  envelope,
  found: true,
  fileId: preferred.id,
  fileName: preferred.name || 'meet-transcript.doc',
  webViewLink: preferred.webViewLink || null,
}}];`;

const assemble = `const guard = $('Guard Not Configured').first().json;
const envelope = guard.envelope;
const timestamp = new Date().toISOString();
const meetingId = envelope.payload?.meeting_id || null;

if (guard.blocked) {
  return [{ json: {
    event_id: envelope.event_id,
    event_type: 'transcript.provider.google_meet',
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
      provider: 'google_meet',
      auto_fetch_status: 'not_configured',
      note: guard.reason,
    },
  }}];
}

const decided = $('Decide Drive Hit').first().json;
if (!decided.found) {
  return [{ json: {
    event_id: envelope.event_id,
    event_type: 'transcript.provider.google_meet',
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
      provider: 'google_meet',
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
    event_type: 'transcript.provider.google_meet',
    schema_version: '1.0.0',
    client_id: envelope.client_id ?? null,
    project_id: envelope.project_id ?? null,
    correlation_id: envelope.correlation_id,
    idempotency_key: envelope.idempotency_key,
    timestamp,
    status: 'failed',
    n8n_execution_id: $execution.id,
    error: { code: 'NOT_AVAILABLE', message: 'Transcript Doc was empty' },
    result: {
      meeting_id: meetingId,
      provider: 'google_meet',
      auto_fetch_status: 'unavailable',
      drive_file_id: decided.fileId,
      note: 'Drive Doc found but export was empty',
    },
  }}];
}

return [{ json: {
  event_id: envelope.event_id,
  event_type: 'transcript.provider.google_meet',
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
    provider: 'google_meet',
    auto_fetch_status: 'succeeded',
    file_name: decided.fileName,
    drive_file_id: decided.fileId,
    web_view_link: decided.webViewLink,
    transcript_text: text.slice(0, 500000),
    extracted_text_preview: text.slice(0, 2000),
    note: 'Fetched Meet transcript Doc from Drive',
  },
}}];`;

const wf = {
  name: "AIWP 09 Google Meet Transcript",
  active: false,
  isArchived: false,
  nodes: [
    {
      id: "d9100000-0000-4000-8000-000000000001",
      name: "Webhook",
      type: "n8n-nodes-base.webhook",
      typeVersion: 2,
      position: [0, 0],
      webhookId: "d9100000-0000-4000-8000-0000000000f1",
      parameters: {
        httpMethod: "POST",
        path: "aiwp/google-meet-transcript",
        responseMode: "responseNode",
        options: {},
      },
    },
    {
      id: "d9100000-0000-4000-8000-000000000002",
      name: "Guard Not Configured",
      type: "n8n-nodes-base.code",
      typeVersion: 2,
      position: [240, 0],
      parameters: { jsCode: validate },
    },
    {
      id: "d9100000-0000-4000-8000-000000000003",
      name: "Respond Accepted",
      type: "n8n-nodes-base.respondToWebhook",
      typeVersion: 1.1,
      position: [500, -160],
      parameters: {
        respondWith: "json",
        responseBody:
          "={{ Object.assign({}, $json.response || { accepted: true, blocked: $json.blocked, provider: 'google_meet' }, { executionId: $execution.id }) }}",
        options: {},
      },
    },
    {
      id: "d9100000-0000-4000-8000-00000000000a",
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
      id: "d9100000-0000-4000-8000-00000000000b",
      name: "Prepare Search",
      type: "n8n-nodes-base.code",
      typeVersion: 2,
      position: [740, 220],
      parameters: { jsCode: prepare },
    },
    {
      id: "d9100000-0000-4000-8000-00000000000c",
      name: "Search Drive Transcripts",
      type: "n8n-nodes-base.httpRequest",
      typeVersion: 4.2,
      position: [980, 220],
      parameters: {
        method: "GET",
        url: "=https://www.googleapis.com/drive/v3/files?pageSize=10&orderBy=createdTime%20desc&fields=files(id,name,createdTime,webViewLink,mimeType)&q={{ encodeURIComponent($json.driveQuery) }}",
        authentication: "predefinedCredentialType",
        nodeCredentialType: "googleDriveOAuth2Api",
        options: {
          timeout: 30000,
          response: { response: { neverError: true } },
        },
      },
      credentials: {
        googleDriveOAuth2Api: {
          id: driveCredId,
          name: "Google Drive account",
        },
      },
    },
    {
      id: "d9100000-0000-4000-8000-00000000000d",
      name: "Decide Drive Hit",
      type: "n8n-nodes-base.code",
      typeVersion: 2,
      position: [1220, 220],
      parameters: { jsCode: decide },
    },
    {
      id: "d9100000-0000-4000-8000-00000000000e",
      name: "IF File Found",
      type: "n8n-nodes-base.if",
      typeVersion: 2,
      position: [1460, 220],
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
      id: "d9100000-0000-4000-8000-00000000000f",
      name: "Export Transcript Doc",
      type: "n8n-nodes-base.httpRequest",
      typeVersion: 4.2,
      position: [1700, 120],
      parameters: {
        method: "GET",
        url: "=https://www.googleapis.com/drive/v3/files/{{ $json.fileId }}/export?mimeType=text/plain",
        authentication: "predefinedCredentialType",
        nodeCredentialType: "googleDriveOAuth2Api",
        options: {
          timeout: 60000,
          response: {
            response: {
              neverError: true,
              responseFormat: "text",
            },
          },
        },
      },
      credentials: {
        googleDriveOAuth2Api: {
          id: driveCredId,
          name: "Google Drive account",
        },
      },
    },
    {
      id: "d9100000-0000-4000-8000-000000000004",
      name: "Assemble Callback",
      type: "n8n-nodes-base.code",
      typeVersion: 2,
      position: [1940, 220],
      parameters: { jsCode: assemble },
    },
    {
      id: "d9100000-0000-4000-8000-000000000005-sign",
      name: "Sign Callback Next.js",
      type: "n8n-nodes-base.code",
      typeVersion: 2,
      position: [2180, 220],
      parameters: { jsCode: signCode },
      notesInFlow: true,
    },
    {
      id: "d9100000-0000-4000-8000-000000000005",
      name: "Callback Next.js",
      type: "n8n-nodes-base.code",
      typeVersion: 2,
      position: [2420, 220],
      parameters: { jsCode: callbackCode },
      notesInFlow: true,
    },
    {
      id: "d9100000-0000-4000-8000-000000000006",
      name: "Notes",
      type: "n8n-nodes-base.stickyNote",
      typeVersion: 1,
      position: [-40, -280],
      parameters: {
        content:
          "## Google Meet Transcripts\nSearches Drive for Meet/Gemini transcript Docs, exports text, callbacks Next.js.\nSet GOOGLE_MEET_TRANSCRIPTS_BOUND=true after a live path check.\nNo transcript Doc → auto_fetch_status=unavailable (not not_configured).\nConsent required before enabling.",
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
        [{ node: "Prepare Search", type: "main", index: 0 }],
      ],
    },
    "Prepare Search": {
      main: [[{ node: "Search Drive Transcripts", type: "main", index: 0 }]],
    },
    "Search Drive Transcripts": {
      main: [[{ node: "Decide Drive Hit", type: "main", index: 0 }]],
    },
    "Decide Drive Hit": {
      main: [[{ node: "IF File Found", type: "main", index: 0 }]],
    },
    "IF File Found": {
      main: [
        [{ node: "Export Transcript Doc", type: "main", index: 0 }],
        [{ node: "Assemble Callback", type: "main", index: 0 }],
      ],
    },
    "Export Transcript Doc": {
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
      workflowKey: "09-google-meet-transcript",
      schemaVersion: "1.0.0",
      targetN8nVersion: "1.72.x",
      webhookPath: "aiwp/google-meet-transcript",
      dependsOn: ["00-error-handler"],
      disabledUntilConfigured: true,
    },
  },
  tags: [{ name: "aiwp-transcripts" }],
};

const out = path.join(root, "workflows", "09-google-meet-transcript.json");
fs.writeFileSync(out, JSON.stringify(wf, null, 2) + "\n");
console.log("Wrote", out, "driveCred", driveCredId);
