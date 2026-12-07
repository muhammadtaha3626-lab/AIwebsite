#!/usr/bin/env node
/**
 * Single MVP workflow: Meet ended → Drive "Google Meet" notes → design concept → dashboard.
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const sign = readFileSync(path.join(root, "n8n/docs/SIGN_CALLBACK_CODE.js"), "utf8");

const validateJs = `const root = $input.first().json;
const body = root.body || root;
const required = ['event_id','event_type','schema_version','correlation_id','idempotency_key','timestamp','payload'];
for (const key of required) {
  if (body[key] === undefined || body[key] === null || body[key] === '') {
    throw new Error('Missing envelope field: ' + key);
  }
}
if (body.schema_version !== '1.0.0') throw new Error('Unsupported schema_version');
if (body.event_type !== 'design.concept.from_meet_notes') throw new Error('Unexpected event_type');
if (!body.client_id) throw new Error('client_id required');
const p = body.payload || {};
if (!p.design_concept_id) throw new Error('design_concept_id required');
if (!p.meeting_id) throw new Error('meeting_id required');
return [{ json: { envelope: body } }];`;

const prepareFolderJs = `const envelope = $input.first().json.envelope;
const p = envelope.payload || {};
const folderName = String(p.drive_folder_name || 'Google Meet').replace(/'/g, "\\\\'");
const q = "mimeType = 'application/vnd.google-apps.folder' and name = '" + folderName + "' and trashed = false";
return [{ json: { envelope, folderQuery: q, folderName } }];`;

const decideFolderJs = `const prep = $('Prepare Folder Search').first().json;
const search = $input.first().json || {};
const files = Array.isArray(search.files) ? search.files : [];
const folder = files[0] || null;
if (!folder?.id) {
  return [{ json: {
    envelope: prep.envelope,
    foundFolder: false,
    reason: 'Drive folder named \"Google Meet\" not found for this Google account. Create/share Meet notes into that folder.',
  }}];
}
return [{ json: {
  envelope: prep.envelope,
  foundFolder: true,
  folderId: folder.id,
  folderName: folder.name || prep.folderName,
}}];`;

const prepareNotesJs = `const folder = $input.first().json;
const envelope = folder.envelope;
const p = envelope.payload || {};
if (!folder.foundFolder) return [{ json: folder }];
const join = String(p.join_url || '');
const codeMatch = join.match(/meet\\.google\\.com\\/([a-z0-9-]+)/i);
const meetingCode = codeMatch ? codeMatch[1] : null;
const title = p.title ? String(p.title).replace(/'/g, "\\\\'") : '';
const bits = [];
bits.push("name contains 'Notes'");
bits.push("name contains 'notes'");
bits.push("name contains 'Gemini'");
if (meetingCode) bits.push("name contains '" + meetingCode + "'");
if (meetingCode) bits.push("fullText contains '" + meetingCode + "'");
if (title) bits.push("name contains '" + title.slice(0, 40) + "'");
const q = [
  "'" + folder.folderId + "' in parents",
  "trashed = false",
  "(mimeType = 'application/vnd.google-apps.document' or mimeType = 'text/plain')",
  '(' + bits.join(' or ') + ')',
].join(' and ');
return [{ json: { ...folder, meetingCode, notesQuery: q } }];`;

const decideNotesJs = `const prep = $('Prepare Notes Search').first().json;
const envelope = prep.envelope;
if (!prep.foundFolder) return [{ json: prep }];
const search = $input.first().json || {};
const files = Array.isArray(search.files) ? search.files : [];
const preferred =
  files.find((f) => /notes by gemini/i.test(f.name || '')) ||
  files.find((f) => /notes/i.test(f.name || '')) ||
  files[0] ||
  null;
if (!preferred?.id) {
  return [{ json: {
    envelope,
    foundFolder: true,
    foundNotes: false,
    folderId: prep.folderId,
    reason: 'No Meet notes Doc found yet in Drive folder \"Google Meet\". End the meeting, wait for notes to appear, then retry Fetch notes & design.',
  }}];
}
return [{ json: {
  envelope,
  foundFolder: true,
  foundNotes: true,
  folderId: prep.folderId,
  fileId: preferred.id,
  fileName: preferred.name || 'meet-notes.doc',
  webViewLink: preferred.webViewLink || null,
  mimeType: preferred.mimeType || '',
}}];`;

const assembleJs = `const envelope = $('Validate Meet Notes Request').first().json.envelope;
const p = envelope.payload || {};
const timestamp = new Date().toISOString();
const conceptId = p.design_concept_id;
const meetingId = p.meeting_id;

const decided = $('Decide Notes Hit').first().json;
if (!decided.foundFolder || !decided.foundNotes) {
  return [{ json: {
    event_id: envelope.event_id,
    event_type: 'design.concept.from_meet_notes',
    schema_version: '1.0.0',
    client_id: envelope.client_id,
    project_id: envelope.project_id ?? null,
    correlation_id: envelope.correlation_id,
    idempotency_key: envelope.idempotency_key,
    timestamp,
    status: 'failed',
    n8n_execution_id: $execution.id,
    error: { code: 'NOT_AVAILABLE', message: decided.reason || 'Meet notes not found' },
    result: {
      design_concept_id: conceptId,
      meeting_id: meetingId,
      note: decided.reason || 'Meet notes not found',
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
    event_type: 'design.concept.from_meet_notes',
    schema_version: '1.0.0',
    client_id: envelope.client_id,
    project_id: envelope.project_id ?? null,
    correlation_id: envelope.correlation_id,
    idempotency_key: envelope.idempotency_key,
    timestamp,
    status: 'failed',
    n8n_execution_id: $execution.id,
    error: { code: 'NOT_AVAILABLE', message: 'Meet notes Doc was empty' },
    result: {
      design_concept_id: conceptId,
      meeting_id: meetingId,
      notes_drive_file_id: decided.fileId,
      notes_file_name: decided.fileName,
    },
  }}];
}

const excerpt = text.slice(0, 1200);
const safe = excerpt.replace(/[<&>]/g, (c) => ({'<':'&lt;','>':'&gt;','&':'&amp;'}[c]));
const title = 'Website design concept';
const summary = 'Design idea from Google Meet notes (Drive folder Google Meet). Stub until Claude is live-verified.';
const html = '<!doctype html><html><head><meta charset="utf-8"/><title>'+title+'</title><style>body{margin:0;font-family:Georgia,serif;background:#0b1220;color:#f8fafc}header{padding:56px 40px;background:linear-gradient(120deg,#0369a1,#0f766e)}h1{margin:0;font-size:52px}p{max-width:680px;line-height:1.55}main{padding:40px;display:grid;gap:20px;grid-template-columns:repeat(auto-fit,minmax(220px,1fr))}section{background:#111827;border-radius:18px;padding:22px}.cta{display:inline-block;margin-top:18px;padding:12px 22px;background:#fbbf24;color:#111;border-radius:999px;font-weight:700;text-decoration:none}.note{opacity:.8;font-size:13px;margin-top:18px}</style></head><body><header><h1>'+title+'</h1><p>Built from Google Meet notes for client review.</p><a class="cta" href="#">Get started</a><p class="note">Notes excerpt (untrusted): '+safe+'</p></header><main><section><h2>Offer</h2><p>Clarify services from the notes — do not invent facts.</p></section><section><h2>About</h2><p>Placeholder until client confirms copy.</p></section><section><h2>Contact</h2><p>Form placeholder only.</p></section></main></body></html>';

function svgDataUrl(label, w, h) {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#0369a1"/><stop offset="1" stop-color="#0f766e"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/><text x="50%" y="46%" text-anchor="middle" fill="#fff" font-family="Georgia,serif" font-size="34">'+label+'</text><text x="50%" y="54%" text-anchor="middle" fill="#e2e8f0" font-family="sans-serif" font-size="16">From Meet notes — stub preview</text></svg>';
  const bytes = [];
  for (let i = 0; i < svg.length; i++) bytes.push(svg.charCodeAt(i) & 0xff);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return 'data:image/svg+xml;base64,' + btoa(bin);
}

return [{ json: {
  event_id: envelope.event_id,
  event_type: 'design.concept.ready',
  schema_version: '1.0.0',
  client_id: envelope.client_id,
  project_id: envelope.project_id ?? null,
  correlation_id: envelope.correlation_id,
  idempotency_key: envelope.idempotency_key,
  timestamp,
  status: 'succeeded',
  n8n_execution_id: $execution.id,
  error: null,
  result: {
    design_concept_id: conceptId,
    meeting_id: meetingId,
    title,
    summary,
    prototype_html: html,
    desktop_preview_data_url: svgDataUrl('Desktop concept', 1440, 900),
    mobile_preview_data_url: svgDataUrl('Mobile concept', 390, 844),
    render_mode: 'stub',
    live_ai: false,
    model: p.model || 'claude-sonnet-4-5',
    content_hash: p.content_hash || null,
    notes_drive_file_id: decided.fileId,
    notes_file_name: decided.fileName,
    notes_preview: text.slice(0, 2000),
    design_spec: {
      source: 'google_meet_notes',
      drive_folder: 'Google Meet',
      layout: 'hero-services-about-contact',
    },
    note: 'Single workflow 53: notes from Drive Google Meet folder → design preview. Replace Assemble with live Claude + /render-html when ready.',
  },
}}];`;

const scheduleCallJs = `// After meeting end, Next.js finds due Google Meet rows and triggers this same workflow's webhook.
const cronSecret = 'PASTE_AIWP_CRON_SECRET';
const appBase = 'https://hurled-gerbil-promptly.ngrok-free.dev';
if (!cronSecret || cronSecret.indexOf('PASTE_') === 0) {
  throw new Error('Paste AIWP_CRON_SECRET into Schedule Call Due Meetings.');
}
const url = appBase.replace(/\\/$/, '') + '/api/v1/internal/meetings/auto-fetch-transcripts';
const response = await this.helpers.httpRequest({
  method: 'POST',
  url,
  headers: {
    'content-type': 'application/json',
    authorization: 'Bearer ' + cronSecret,
    'ngrok-skip-browser-warning': 'true',
  },
  body: {},
  returnFullResponse: true,
  ignoreHttpStatusErrors: true,
});
const statusCode = response.statusCode || response.status || 0;
const body =
  typeof response.body === 'string'
    ? response.body
    : JSON.stringify(response.body ?? {});
if (statusCode < 200 || statusCode >= 300) {
  throw new Error('Due-meetings poller HTTP ' + statusCode + ': ' + String(body).slice(0, 300));
}
return [{ json: { statusCode, body: typeof response.body === 'string' ? JSON.parse(body || '{}') : response.body } }];`;

const callbackJs = `const item = $input.first().json;
const rawBody = item.rawBody;
if (!rawBody || !item.signature || !item.timestamp) {
  throw new Error('Missing rawBody/signature/timestamp for callback');
}
const url = 'https://hurled-gerbil-promptly.ngrok-free.dev/api/webhooks/n8n/callback';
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
  throw new Error('Callback failed HTTP ' + statusCode + ': ' + String(body).slice(0, 300));
}
return [{ json: { callback_status_code: statusCode, callback_ok: true } }];`;

const driveCred = {
  googleDriveOAuth2Api: {
    id: "eo6LLunBSAz0exP7",
    name: "Google Drive account",
  },
};

const wf = {
  name: "AIWP 53 Meet Notes Design Concept",
  active: false,
  isArchived: false,
  nodes: [
    {
      id: "e5300000-0000-4000-8000-000000000001",
      name: "Every 15 Minutes",
      type: "n8n-nodes-base.scheduleTrigger",
      typeVersion: 1.2,
      position: [0, -220],
      parameters: {
        rule: { interval: [{ field: "minutes", minutesInterval: 15 }] },
      },
    },
    {
      id: "e5300000-0000-4000-8000-000000000002",
      name: "Schedule Call Due Meetings",
      type: "n8n-nodes-base.code",
      typeVersion: 2,
      position: [260, -220],
      parameters: { jsCode: scheduleCallJs },
      notesInFlow: true,
      notes: "Paste AIWP_CRON_SECRET. Next.js enqueues workflow webhook for due Meet meetings.",
    },
    {
      id: "e5300000-0000-4000-8000-000000000010",
      name: "Webhook",
      type: "n8n-nodes-base.webhook",
      typeVersion: 2,
      position: [0, 120],
      webhookId: "e5300000-0000-4000-8000-0000000000f1",
      parameters: {
        httpMethod: "POST",
        path: "aiwp/meet-notes-design-concept",
        responseMode: "responseNode",
        options: {},
      },
    },
    {
      id: "e5300000-0000-4000-8000-000000000011",
      name: "Validate Meet Notes Request",
      type: "n8n-nodes-base.code",
      typeVersion: 2,
      position: [260, 120],
      parameters: { jsCode: validateJs },
    },
    {
      id: "e5300000-0000-4000-8000-000000000012",
      name: "Respond Accepted",
      type: "n8n-nodes-base.respondToWebhook",
      typeVersion: 1.1,
      position: [520, -40],
      parameters: {
        respondWith: "json",
        responseBody:
          "={{ { accepted: true, design_concept_id: $json.envelope.payload.design_concept_id, executionId: $execution.id } }}",
        options: {},
      },
    },
    {
      id: "e5300000-0000-4000-8000-000000000013",
      name: "Prepare Folder Search",
      type: "n8n-nodes-base.code",
      typeVersion: 2,
      position: [520, 200],
      parameters: { jsCode: prepareFolderJs },
    },
    {
      id: "e5300000-0000-4000-8000-000000000014",
      name: "Search Google Meet Folder",
      type: "n8n-nodes-base.httpRequest",
      typeVersion: 4.2,
      position: [780, 200],
      parameters: {
        method: "GET",
        url: "=https://www.googleapis.com/drive/v3/files?pageSize=5&fields=files(id,name)&q={{ encodeURIComponent($json.folderQuery) }}",
        authentication: "predefinedCredentialType",
        nodeCredentialType: "googleDriveOAuth2Api",
        options: {
          timeout: 30000,
          response: { response: { neverError: true } },
        },
      },
      credentials: driveCred,
    },
    {
      id: "e5300000-0000-4000-8000-000000000015",
      name: "Decide Folder Hit",
      type: "n8n-nodes-base.code",
      typeVersion: 2,
      position: [1040, 200],
      parameters: { jsCode: decideFolderJs },
    },
    {
      id: "e5300000-0000-4000-8000-000000000016",
      name: "Prepare Notes Search",
      type: "n8n-nodes-base.code",
      typeVersion: 2,
      position: [1300, 200],
      parameters: { jsCode: prepareNotesJs },
    },
    {
      id: "e5300000-0000-4000-8000-000000000017",
      name: "Search Notes In Folder",
      type: "n8n-nodes-base.httpRequest",
      typeVersion: 4.2,
      position: [1560, 200],
      parameters: {
        method: "GET",
        url: "=https://www.googleapis.com/drive/v3/files?pageSize=10&orderBy=createdTime%20desc&fields=files(id,name,createdTime,webViewLink,mimeType)&q={{ encodeURIComponent($json.notesQuery || \"name = '__none__'\") }}",
        authentication: "predefinedCredentialType",
        nodeCredentialType: "googleDriveOAuth2Api",
        options: {
          timeout: 30000,
          response: { response: { neverError: true } },
        },
      },
      credentials: driveCred,
    },
    {
      id: "e5300000-0000-4000-8000-000000000018",
      name: "Decide Notes Hit",
      type: "n8n-nodes-base.code",
      typeVersion: 2,
      position: [1820, 200],
      parameters: { jsCode: decideNotesJs },
    },
    {
      id: "e5300000-0000-4000-8000-000000000019",
      name: "IF Notes Found",
      type: "n8n-nodes-base.if",
      typeVersion: 2,
      position: [2080, 200],
      parameters: {
        conditions: {
          options: { caseSensitive: true, leftValue: "", typeValidation: "strict" },
          conditions: [
            {
              id: "found",
              leftValue: "={{ $json.foundNotes }}",
              rightValue: true,
              operator: { type: "boolean", operation: "true" },
            },
          ],
          combinator: "and",
        },
      },
    },
    {
      id: "e5300000-0000-4000-8000-00000000001a",
      name: "Export Notes Doc",
      type: "n8n-nodes-base.httpRequest",
      typeVersion: 4.2,
      position: [2340, 80],
      parameters: {
        method: "GET",
        url: "=https://www.googleapis.com/drive/v3/files/{{ $json.fileId }}/export?mimeType=text/plain",
        authentication: "predefinedCredentialType",
        nodeCredentialType: "googleDriveOAuth2Api",
        options: {
          timeout: 60000,
          response: {
            response: { neverError: true, responseFormat: "text" },
          },
        },
      },
      credentials: driveCred,
    },
    {
      id: "e5300000-0000-4000-8000-00000000001b",
      name: "Assemble Design Callback",
      type: "n8n-nodes-base.code",
      typeVersion: 2,
      position: [2600, 200],
      parameters: { jsCode: assembleJs },
      notes: "Stub Claude + SVG previews. Wire Anthropic + qa-runner /render-html for live PNGs.",
    },
    {
      id: "e5300000-0000-4000-8000-00000000001c-sign",
      name: "Sign Callback Next.js",
      type: "n8n-nodes-base.code",
      typeVersion: 2,
      position: [2860, 200],
      parameters: { jsCode: sign },
      notesInFlow: true,
    },
    {
      id: "e5300000-0000-4000-8000-00000000001d",
      name: "Callback Next.js",
      type: "n8n-nodes-base.code",
      typeVersion: 2,
      position: [3120, 200],
      parameters: { jsCode: callbackJs },
      notesInFlow: true,
    },
    {
      id: "e5300000-0000-4000-8000-00000000001e",
      name: "Notes",
      type: "n8n-nodes-base.stickyNote",
      typeVersion: 1,
      position: [-40, -420],
      parameters: {
        content:
          "## ONE flow: Meet notes → design PNG\n1) Schedule (15m) asks Next.js for due Meet meetings → enqueues this webhook.\n2) Webhook finds Drive folder **Google Meet**, exports notes, builds design preview, callbacks dashboard.\nPaste cron secret + HMAC. Bind Drive OAuth. Claude stub until credential live.\nDashboard: Fetch notes & design → Design Review Yes/No.",
        height: 220,
        width: 520,
      },
    },
  ],
  connections: {
    "Every 15 Minutes": {
      main: [[{ node: "Schedule Call Due Meetings", type: "main", index: 0 }]],
    },
    Webhook: {
      main: [[{ node: "Validate Meet Notes Request", type: "main", index: 0 }]],
    },
    "Validate Meet Notes Request": {
      main: [
        [
          { node: "Respond Accepted", type: "main", index: 0 },
          { node: "Prepare Folder Search", type: "main", index: 0 },
        ],
      ],
    },
    "Prepare Folder Search": {
      main: [[{ node: "Search Google Meet Folder", type: "main", index: 0 }]],
    },
    "Search Google Meet Folder": {
      main: [[{ node: "Decide Folder Hit", type: "main", index: 0 }]],
    },
    "Decide Folder Hit": {
      main: [[{ node: "Prepare Notes Search", type: "main", index: 0 }]],
    },
    "Prepare Notes Search": {
      main: [[{ node: "Search Notes In Folder", type: "main", index: 0 }]],
    },
    "Search Notes In Folder": {
      main: [[{ node: "Decide Notes Hit", type: "main", index: 0 }]],
    },
    "Decide Notes Hit": {
      main: [[{ node: "IF Notes Found", type: "main", index: 0 }]],
    },
    "IF Notes Found": {
      main: [
        [{ node: "Export Notes Doc", type: "main", index: 0 }],
        [{ node: "Assemble Design Callback", type: "main", index: 0 }],
      ],
    },
    "Export Notes Doc": {
      main: [[{ node: "Assemble Design Callback", type: "main", index: 0 }]],
    },
    "Assemble Design Callback": {
      main: [[{ node: "Sign Callback Next.js", type: "main", index: 0 }]],
    },
    "Sign Callback Next.js": {
      main: [[{ node: "Callback Next.js", type: "main", index: 0 }]],
    },
  },
  settings: { executionOrder: "v1", errorWorkflow: "" },
  meta: {
    aiwp: {
      workflowKey: "53-meet-notes-design-concept",
      schemaVersion: "1.0.0",
      targetN8nVersion: "1.72.x",
      webhookPath: "aiwp/meet-notes-design-concept",
    },
  },
  tags: [{ name: "aiwp-design-concept" }],
};

const out = path.join(root, "n8n/workflows/53-meet-notes-design-concept.json");
writeFileSync(out, JSON.stringify(wf, null, 2));
console.log("wrote", out);
