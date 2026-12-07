/**
 * Rewrite AIWP Drive workflows 04–07 with live Google Drive HTTP/API nodes.
 * Credentials are referenced by name only (no secrets). After import, select
 * "Google Drive account" on Drive HTTP / Google Drive nodes if unbound.
 *
 * Usage: node n8n/scripts/build-live-drive-workflows.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const workflowsDir = path.join(__dirname, "..", "workflows");

const DRIVE_FOLDER_KEYS = [
  "client_profile",
  "meeting_transcripts",
  "requirements",
  "brand_assets",
  "website_projects",
  "website_versions",
  "feedback",
  "approvals",
  "backups",
];

const CALLBACK_URL =
  "https://hurled-gerbil-promptly.ngrok-free.dev/api/webhooks/n8n/callback";

const DRIVE_CREDENTIAL = {
  googleDriveOAuth2Api: {
    id: "GOOGLE_DRIVE_OAUTH_CREDENTIAL_ID",
    name: "Google Drive account",
  },
};

function readSignCode(fileName) {
  const wf = JSON.parse(fs.readFileSync(path.join(workflowsDir, fileName), "utf8"));
  const sign = wf.nodes.find((n) => n.name === "Sign Callback Next.js");
  if (!sign) throw new Error(`Sign node missing in ${fileName}`);
  return sign.parameters.jsCode;
}

function callbackHttpNode(id, position) {
  // Code node: HTTP Request v4 raw-body expressions have sent Content-Length 0
  // against Next.js, causing HMAC 401. helpers.httpRequest posts exact bytes.
  return {
    id,
    name: "Callback Next.js",
    type: "n8n-nodes-base.code",
    typeVersion: 2,
    position,
    parameters: {
      jsCode: `const item = $input.first().json;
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
return [{ json: { callback_status_code: statusCode, callback_ok: true } }];`,
    },
    notesInFlow: true,
    notes:
      "POSTs exact rawBody used for HMAC via helpers.httpRequest (avoids empty-body HTTP Request bug).",
  };
}

function signNode(id, position, jsCode) {
  return {
    id,
    name: "Sign Callback Next.js",
    type: "n8n-nodes-base.code",
    typeVersion: 2,
    position,
    parameters: { jsCode },
    notesInFlow: true,
    notes:
      "HMAC-SHA256 hex over `${timestamp}.${rawBody}` in plain JavaScript. Paste N8N_WEBHOOK_HMAC_SECRET into the secret constant in this node.",
  };
}

function driveHttpNode(opts) {
  return {
    id: opts.id,
    name: opts.name,
    type: "n8n-nodes-base.httpRequest",
    typeVersion: 4.2,
    position: opts.position,
    credentials: DRIVE_CREDENTIAL,
    parameters: {
      method: opts.method,
      url: opts.url,
      authentication: "predefinedCredentialType",
      nodeCredentialType: "googleDriveOAuth2Api",
      sendQuery: Boolean(opts.query?.length),
      ...(opts.query?.length
        ? {
            queryParameters: {
              parameters: opts.query,
            },
          }
        : {}),
      sendHeaders: true,
      headerParameters: {
        parameters: [
          { name: "Accept", value: "application/json" },
          ...(opts.jsonBody
            ? [{ name: "Content-Type", value: "application/json" }]
            : []),
        ],
      },
      ...(opts.jsonBody
        ? {
            sendBody: true,
            specifyBody: "json",
            jsonBody: opts.jsonBody,
          }
        : {}),
      options: {
        timeout: 30000,
        response: {
          response: {
            neverError: true,
          },
        },
      },
    },
  };
}

function build04(signCode) {
  const searchQuery =
    "={{ 'appProperties has { key=\"aiwp_client_id\" and value=\"' + $json.envelope.client_id + '\" } and mimeType = \"application/vnd.google-apps.folder\" and trashed = false' }}";

  const resolveParentCode = `const envelope = $('Validate Provision Envelope').first().json.envelope;
const payload = envelope.payload || {};
const clientId = envelope.client_id;
const required = payload.required_folder_keys || ${JSON.stringify(DRIVE_FOLDER_KEYS)};
const search = $input.first().json || {};
const files = Array.isArray(search.files) ? search.files : [];
const byKey = {};
let parentId = payload.existing_parent_folder_id || null;
for (const f of files) {
  const props = f.appProperties || {};
  if (props.aiwp_client_id !== clientId) continue;
  const key = props.aiwp_folder_key || '';
  if (!key || key === 'root') {
    parentId = parentId || f.id;
  } else {
    byKey[key] = f.id;
  }
}
const existingFolders = { ...(payload.existing_folders || {}), ...byKey };
const display = payload.display_name || payload.email || clientId;
return [{ json: {
  envelope,
  clientId,
  required,
  parentId,
  existingFolders,
  createParent: !parentId,
  parentName: 'AIWP ' + display,
  timestamp: new Date().toISOString(),
}}];`;

  const afterParentCode = `const planned = $('Resolve Parent Plan').first().json;
const created = $input.first().json || {};
let parentId = planned.parentId;
let createError = null;
if (planned.createParent) {
  if (created.id) parentId = created.id;
  else createError = created.error || created.message || 'Failed to create parent folder';
}
if (!parentId) {
  return [{ json: {
    event_id: planned.envelope.event_id,
    event_type: 'drive.provision',
    schema_version: '1.0.0',
    client_id: planned.clientId,
    project_id: planned.envelope.project_id ?? null,
    correlation_id: planned.envelope.correlation_id,
    idempotency_key: planned.envelope.idempotency_key,
    timestamp: new Date().toISOString(),
    status: 'failed',
    n8n_execution_id: $execution.id,
    error: { code: 'DRIVE_PARENT_CREATE_FAILED', message: String(createError || 'parent_folder_id missing') },
    result: { parent_folder_id: null, folders: planned.existingFolders, partial_failure: false }
  }}];
}
const missing = planned.required.filter((k) => !planned.existingFolders[k]);
if (!missing.length) {
  return [{ json: {
    event_id: planned.envelope.event_id,
    event_type: 'drive.provision',
    schema_version: '1.0.0',
    client_id: planned.clientId,
    project_id: planned.envelope.project_id ?? null,
    correlation_id: planned.envelope.correlation_id,
    idempotency_key: planned.envelope.idempotency_key,
    timestamp: new Date().toISOString(),
    status: 'succeeded',
    n8n_execution_id: $execution.id,
    result: {
      parent_folder_id: parentId,
      folders: planned.existingFolders,
      shared_drive_id: null,
      partial_failure: false,
      app_properties: { aiwp_client_id: planned.clientId }
    }
  }}];
}
return missing.map((folderKey) => ({ json: {
  mode: 'create_subfolder',
  folderKey,
  parentId,
  planned,
  name: folderKey,
}}));`;

  const assembleCode = `const items = $input.all().map((i) => i.json);
const first = items[0] || {};
if (first.status === 'succeeded' || first.status === 'failed') {
  return [{ json: first }];
}
const planned = first.planned;
const folders = { ...planned.existingFolders };
let created = 0;
let failed = 0;
for (const item of items) {
  const res = item.createResponse || item;
  if (res.id && item.folderKey) {
    folders[item.folderKey] = res.id;
    created += 1;
  } else {
    failed += 1;
  }
}
const partial = failed > 0 && created > 0;
const ok = failed === 0;
return [{ json: {
  event_id: planned.envelope.event_id,
  event_type: 'drive.provision',
  schema_version: '1.0.0',
  client_id: planned.clientId,
  project_id: planned.envelope.project_id ?? null,
  correlation_id: planned.envelope.correlation_id,
  idempotency_key: planned.envelope.idempotency_key,
  timestamp: new Date().toISOString(),
  status: ok ? 'succeeded' : (partial ? 'failed' : 'failed'),
  n8n_execution_id: $execution.id,
  error: ok ? undefined : { code: 'DRIVE_SUBFOLDER_CREATE_FAILED', message: failed + ' subfolder create(s) failed' },
  result: {
    parent_folder_id: first.parentId,
    folders,
    shared_drive_id: null,
    partial_failure: partial || (!ok && Boolean(first.parentId)),
    app_properties: { aiwp_client_id: planned.clientId }
  }
}}];`;

  const attachCreateResponseCode = `const plannedByKey = Object.fromEntries(
  $('Ensure Subfolders Plan').all().map((i) => [i.json.folderKey, i.json]),
);
return $input.all().map((item) => {
  const created = item.json || {};
  const folderKey =
    created.name ||
    created.appProperties?.aiwp_folder_key ||
    null;
  const plannedItem = folderKey ? plannedByKey[folderKey] : null;
  if (!plannedItem) {
    return {
      json: {
        folderKey,
        parentId: null,
        planned: null,
        createResponse: {
          id: created.id || null,
          error: 'unmatched subfolder create result',
        },
      },
    };
  }
  return {
    json: {
      folderKey: plannedItem.folderKey,
      parentId: plannedItem.parentId,
      planned: plannedItem.planned,
      createResponse: {
        id: created.id || null,
        error: created.error || created.message || null,
      },
    },
  };
});`;

  return {
    name: "AIWP 04 Google Drive Provisioning",
    active: false,
    nodes: [
      {
        id: "e5000000-0000-4000-8000-000000000001",
        name: "Webhook",
        type: "n8n-nodes-base.webhook",
        typeVersion: 2,
        position: [0, 0],
        webhookId: "e5000000-0000-4000-8000-0000000000aa",
        parameters: {
          httpMethod: "POST",
          path: "aiwp/google-drive-provisioning",
          responseMode: "responseNode",
          options: {},
        },
      },
      {
        id: "e5000000-0000-4000-8000-000000000002",
        name: "Validate Provision Envelope",
        type: "n8n-nodes-base.code",
        typeVersion: 2,
        position: [240, 0],
        parameters: {
          jsCode: `const root = $input.first().json;
const body = root.body || root;
const required = ['event_id','event_type','schema_version','client_id','correlation_id','idempotency_key','timestamp','payload'];
for (const key of required) {
  if (body[key] === undefined || body[key] === null || body[key] === '') {
    throw new Error('Missing envelope field: ' + key);
  }
}
if (body.schema_version !== '1.0.0') throw new Error('Unsupported schema_version: ' + body.schema_version);
if (body.event_type !== 'drive.provision') throw new Error('Unexpected event_type: ' + body.event_type);
const keys = body.payload?.required_folder_keys || [];
if (!Array.isArray(keys) || keys.length === 0) throw new Error('required_folder_keys missing');
return [{ json: { envelope: body, accepted_at: new Date().toISOString() } }];`,
        },
      },
      {
        id: "e5000000-0000-4000-8000-000000000003",
        name: "Respond Accepted",
        type: "n8n-nodes-base.respondToWebhook",
        typeVersion: 1.1,
        position: [500, -180],
        parameters: {
          respondWith: "json",
          responseBody:
            "={{ { accepted: true, event_id: $json.envelope.event_id, correlation_id: $json.envelope.correlation_id, client_id: $json.envelope.client_id, executionId: $execution.id } }}",
          options: {},
        },
      },
      driveHttpNode({
        id: "e5000000-0000-4000-8000-000000000010",
        name: "Search Client Folders",
        position: [500, 120],
        method: "GET",
        url: "https://www.googleapis.com/drive/v3/files",
        query: [
          { name: "q", value: searchQuery },
          {
            name: "fields",
            value: "files(id,name,appProperties,parents,mimeType)",
          },
          { name: "pageSize", value: "100" },
          { name: "spaces", value: "drive" },
          { name: "supportsAllDrives", value: "true" },
          { name: "includeItemsFromAllDrives", value: "true" },
        ],
      }),
      {
        id: "e5000000-0000-4000-8000-000000000011",
        name: "Resolve Parent Plan",
        type: "n8n-nodes-base.code",
        typeVersion: 2,
        position: [740, 120],
        parameters: { jsCode: resolveParentCode },
      },
      {
        id: "e5000000-0000-4000-8000-000000000012",
        name: "Needs Parent?",
        type: "n8n-nodes-base.if",
        typeVersion: 2,
        position: [980, 120],
        parameters: {
          conditions: {
            options: {
              caseSensitive: true,
              leftValue: "",
              typeValidation: "strict",
            },
            conditions: [
              {
                id: "needs-parent",
                leftValue: "={{ $json.createParent }}",
                rightValue: true,
                operator: { type: "boolean", operation: "true" },
              },
            ],
            combinator: "and",
          },
          options: {},
        },
      },
      driveHttpNode({
        id: "e5000000-0000-4000-8000-000000000013",
        name: "Create Parent Folder",
        position: [1220, 0],
        method: "POST",
        url: "https://www.googleapis.com/drive/v3/files?supportsAllDrives=true",
        jsonBody:
          "={{ JSON.stringify({ name: $json.parentName, mimeType: 'application/vnd.google-apps.folder', appProperties: { aiwp_client_id: $json.clientId, aiwp_folder_key: 'root' } }) }}",
      }),
      {
        id: "e5000000-0000-4000-8000-000000000014",
        name: "Ensure Subfolders Plan",
        type: "n8n-nodes-base.code",
        typeVersion: 2,
        position: [1460, 120],
        parameters: { jsCode: afterParentCode },
      },
      {
        id: "e5000000-0000-4000-8000-000000000015",
        name: "Has Subfolder Creates?",
        type: "n8n-nodes-base.if",
        typeVersion: 2,
        position: [1700, 120],
        parameters: {
          conditions: {
            options: {
              caseSensitive: true,
              leftValue: "",
              typeValidation: "strict",
            },
            conditions: [
              {
                id: "has-create",
                leftValue: "={{ $json.mode }}",
                rightValue: "create_subfolder",
                operator: { type: "string", operation: "equals" },
              },
            ],
            combinator: "and",
          },
          options: {},
        },
      },
      driveHttpNode({
        id: "e5000000-0000-4000-8000-000000000016",
        name: "Create Subfolder",
        position: [1940, 0],
        method: "POST",
        url: "https://www.googleapis.com/drive/v3/files?supportsAllDrives=true",
        jsonBody:
          "={{ JSON.stringify({ name: $json.name, mimeType: 'application/vnd.google-apps.folder', parents: [$json.parentId], appProperties: { aiwp_client_id: $json.planned.clientId, aiwp_folder_key: $json.folderKey } }) }}",
      }),
      {
        id: "e5000000-0000-4000-8000-000000000017",
        name: "Normalize Subfolder Result",
        type: "n8n-nodes-base.code",
        typeVersion: 2,
        position: [2180, 0],
        parameters: {
          mode: "runOnceForAllItems",
          jsCode: attachCreateResponseCode,
        },
      },
      {
        id: "e5000000-0000-4000-8000-000000000018",
        name: "Assemble Provision Callback",
        type: "n8n-nodes-base.code",
        typeVersion: 2,
        position: [2420, 120],
        parameters: {
          mode: "runOnceForAllItems",
          jsCode: assembleCode,
        },
      },
      signNode("e5000000-0000-4000-8000-000000000005-sign", [2660, 120], signCode),
      callbackHttpNode("e5000000-0000-4000-8000-000000000005", [2900, 120]),
      {
        id: "e5000000-0000-4000-8000-000000000006",
        name: "Notes",
        type: "n8n-nodes-base.stickyNote",
        typeVersion: 1,
        position: [-80, -300],
        parameters: {
          content:
            "## AIWP Google Drive Provisioning (live)\nPath: `aiwp/google-drive-provisioning`\nEvent: `drive.provision`\nCreates one parent + standard subfolders via Drive API.\nIdentity: folder ID + appProperties.aiwp_client_id / aiwp_folder_key.\nBind credential: **Google Drive account** on Search/Create HTTP nodes.",
          height: 260,
          width: 460,
        },
      },
    ],
    connections: {
      Webhook: {
        main: [[{ node: "Validate Provision Envelope", type: "main", index: 0 }]],
      },
      "Validate Provision Envelope": {
        main: [
          [
            { node: "Respond Accepted", type: "main", index: 0 },
            { node: "Search Client Folders", type: "main", index: 0 },
          ],
        ],
      },
      "Search Client Folders": {
        main: [[{ node: "Resolve Parent Plan", type: "main", index: 0 }]],
      },
      "Resolve Parent Plan": {
        main: [[{ node: "Needs Parent?", type: "main", index: 0 }]],
      },
      "Needs Parent?": {
        main: [
          [{ node: "Create Parent Folder", type: "main", index: 0 }],
          [{ node: "Ensure Subfolders Plan", type: "main", index: 0 }],
        ],
      },
      "Create Parent Folder": {
        main: [[{ node: "Ensure Subfolders Plan", type: "main", index: 0 }]],
      },
      "Ensure Subfolders Plan": {
        main: [[{ node: "Has Subfolder Creates?", type: "main", index: 0 }]],
      },
      "Has Subfolder Creates?": {
        main: [
          [{ node: "Create Subfolder", type: "main", index: 0 }],
          [{ node: "Assemble Provision Callback", type: "main", index: 0 }],
        ],
      },
      "Create Subfolder": {
        main: [[{ node: "Normalize Subfolder Result", type: "main", index: 0 }]],
      },
      "Normalize Subfolder Result": {
        main: [[{ node: "Assemble Provision Callback", type: "main", index: 0 }]],
      },
      "Assemble Provision Callback": {
        main: [[{ node: "Sign Callback Next.js", type: "main", index: 0 }]],
      },
      "Sign Callback Next.js": {
        main: [[{ node: "Callback Next.js", type: "main", index: 0 }]],
      },
    },
    settings: { executionOrder: "v1" },
    meta: {
      aiwp: {
        workflowKey: "04-google-drive-provisioning",
        schemaVersion: "1.0.0",
        targetN8nVersion: "1.72.x",
        webhookPath: "aiwp/google-drive-provisioning",
        driveLive: true,
        dependsOn: ["00-error-handler"],
      },
    },
    tags: [{ name: "aiwp-drive" }],
  };
}

function build05(signCode) {
  const buildCallbackCode = `const meta = $('Parse Upload Meta').first().json.meta;
const upload = $input.first().json || {};
const timestamp = new Date().toISOString();
const driveFileId = upload.id || upload.driveId || null;
const ok = Boolean(driveFileId);
return [{ json: {
  event_id: meta.client_file_id,
  event_type: 'drive.file.upload',
  schema_version: '1.0.0',
  client_id: meta.client_id,
  correlation_id: meta.correlation_id,
  idempotency_key: meta.idempotency_key,
  timestamp,
  status: ok ? 'succeeded' : 'failed',
  n8n_execution_id: $execution.id,
  error: ok ? undefined : { code: 'DRIVE_UPLOAD_FAILED', message: upload.error?.message || upload.message || 'Upload failed' },
  result: {
    client_file_id: meta.client_file_id,
    drive_file_id: driveFileId,
    web_view_link: upload.webViewLink || null,
    folder_key: meta.folder_key,
    target_folder_id: meta.target_folder_id
  }
}}];`;

  return {
    name: "AIWP 05 Google Drive File Upload",
    active: false,
    nodes: [
      {
        id: "f6000000-0000-4000-8000-000000000001",
        name: "Webhook",
        type: "n8n-nodes-base.webhook",
        typeVersion: 2,
        position: [0, 0],
        webhookId: "f6000000-0000-4000-8000-0000000000bb",
        parameters: {
          httpMethod: "POST",
          path: "aiwp/google-drive-file-upload",
          responseMode: "responseNode",
          options: {
            binaryPropertyName: "data",
          },
        },
      },
      {
        id: "f6000000-0000-4000-8000-000000000002",
        name: "Parse Upload Meta",
        type: "n8n-nodes-base.code",
        typeVersion: 2,
        position: [260, 0],
        parameters: {
          jsCode: `const root = $input.first().json;
const binary = $input.first().binary || {};
const headers = root.headers || {};
const metaB64 = headers['x-aiwp-meta'] || headers['X-Aiwp-Meta'];
if (!metaB64) throw new Error('Missing x-aiwp-meta header');
let metaJson;
try {
  metaJson = Buffer.from(String(metaB64), 'base64url').toString('utf8');
} catch (e) {
  metaJson = Buffer.from(String(metaB64), 'base64').toString('utf8');
}
const meta = JSON.parse(metaJson);
if (meta.event_type !== 'drive.file.upload') throw new Error('Unexpected event_type');
if (!meta.client_id || !meta.client_file_id || !meta.target_folder_id) {
  throw new Error('Upload meta incomplete');
}
return [{ json: {
  meta,
  binaryPresent: Boolean(binary.data || root.binary),
  accepted_at: new Date().toISOString()
}, binary }];`,
        },
      },
      {
        id: "f6000000-0000-4000-8000-000000000003",
        name: "Respond Accepted",
        type: "n8n-nodes-base.respondToWebhook",
        typeVersion: 1.1,
        position: [520, -160],
        parameters: {
          respondWith: "json",
          responseBody:
            "={{ { accepted: true, client_file_id: $json.meta.client_file_id, correlation_id: $json.meta.correlation_id, executionId: $execution.id } }}",
          options: {},
        },
      },
      {
        id: "f6000000-0000-4000-8000-000000000010",
        name: "Upload To Drive",
        type: "n8n-nodes-base.googleDrive",
        typeVersion: 3,
        position: [520, 120],
        credentials: DRIVE_CREDENTIAL,
        parameters: {
          resource: "file",
          operation: "upload",
          name: "={{ $json.meta.file_name }}",
          driveId: {
            __rl: true,
            mode: "list",
            value: "myDrive",
          },
          folderId: {
            __rl: true,
            mode: "id",
            value: "={{ $json.meta.target_folder_id }}",
          },
          inputDataFieldName: "data",
          options: {
            appPropertiesUi: {
              appPropertyValues: [
                {
                  key: "aiwp_client_id",
                  value: "={{ $json.meta.client_id }}",
                },
                {
                  key: "aiwp_folder_key",
                  value: "={{ $json.meta.folder_key }}",
                },
                {
                  key: "aiwp_client_file_id",
                  value: "={{ $json.meta.client_file_id }}",
                },
              ],
            },
          },
        },
      },
      {
        id: "f6000000-0000-4000-8000-000000000004",
        name: "Build Upload Callback",
        type: "n8n-nodes-base.code",
        typeVersion: 2,
        position: [780, 120],
        parameters: { jsCode: buildCallbackCode },
      },
      signNode("f6000000-0000-4000-8000-000000000005-sign", [1020, 120], signCode),
      callbackHttpNode("f6000000-0000-4000-8000-000000000005", [1260, 120]),
      {
        id: "f6000000-0000-4000-8000-000000000006",
        name: "Notes",
        type: "n8n-nodes-base.stickyNote",
        typeVersion: 1,
        position: [-60, -300],
        parameters: {
          content:
            "## AIWP Google Drive File Upload (live)\nPath: `aiwp/google-drive-file-upload`\nStreams binary to Drive; sets appProperties; never public ACL.\nBind credential: **Google Drive account**.",
          height: 220,
          width: 420,
        },
      },
    ],
    connections: {
      Webhook: {
        main: [[{ node: "Parse Upload Meta", type: "main", index: 0 }]],
      },
      "Parse Upload Meta": {
        main: [
          [
            { node: "Respond Accepted", type: "main", index: 0 },
            { node: "Upload To Drive", type: "main", index: 0 },
          ],
        ],
      },
      "Upload To Drive": {
        main: [[{ node: "Build Upload Callback", type: "main", index: 0 }]],
      },
      "Build Upload Callback": {
        main: [[{ node: "Sign Callback Next.js", type: "main", index: 0 }]],
      },
      "Sign Callback Next.js": {
        main: [[{ node: "Callback Next.js", type: "main", index: 0 }]],
      },
    },
    settings: { executionOrder: "v1" },
    meta: {
      aiwp: {
        workflowKey: "05-google-drive-file-upload",
        schemaVersion: "1.0.0",
        targetN8nVersion: "1.72.x",
        webhookPath: "aiwp/google-drive-file-upload",
        driveLive: true,
        dependsOn: ["00-error-handler"],
      },
    },
    tags: [{ name: "aiwp-drive" }],
  };
}

function build06(signCode) {
  const buildCode = `const item = $('Validate Manage Request').first().json;
const envelope = item.envelope;
const payload = envelope.payload || {};
const drive = $input.first().json || {};
const operation = item.operation;
const timestamp = new Date().toISOString();
const eventType = envelope.event_type || ('drive.file.' + operation);
const ok = !(drive.error || drive.message === 'Not Found');
return [{ json: {
  event_id: envelope.event_id,
  event_type: eventType,
  schema_version: '1.0.0',
  client_id: envelope.client_id || payload.client_id || null,
  correlation_id: envelope.correlation_id,
  idempotency_key: envelope.idempotency_key,
  timestamp,
  status: ok ? 'succeeded' : 'failed',
  n8n_execution_id: $execution.id,
  error: ok ? undefined : { code: 'DRIVE_MANAGE_FAILED', message: drive.error?.message || drive.message || 'manage failed' },
  result: {
    operation,
    drive_file_id: payload.drive_file_id || drive.id || null,
    client_file_id: payload.client_file_id || null,
    files: drive.files || undefined,
    name: drive.name || undefined,
    mimeType: drive.mimeType || undefined,
    webViewLink: drive.webViewLink || undefined
  }
}}];`;

  return {
    name: "AIWP 06 Google Drive File Management",
    active: false,
    nodes: [
      {
        id: "a7000000-0000-4000-8000-000000000001",
        name: "Webhook",
        type: "n8n-nodes-base.webhook",
        typeVersion: 2,
        position: [0, 0],
        webhookId: "a7000000-0000-4000-8000-0000000000cc",
        parameters: {
          httpMethod: "POST",
          path: "aiwp/google-drive-file-management",
          responseMode: "responseNode",
          options: {},
        },
      },
      {
        id: "a7000000-0000-4000-8000-000000000002",
        name: "Validate Manage Request",
        type: "n8n-nodes-base.code",
        typeVersion: 2,
        position: [260, 0],
        parameters: {
          jsCode: `const root = $input.first().json;
const body = root.body || root;
const envelope = body.event_id ? body : (body.envelope || body);
const payload = envelope.payload || {};
const operation = payload.operation || body.operation;
if (!operation || !['list','metadata','download'].includes(operation)) {
  throw new Error('operation must be list|metadata|download');
}
return [{ json: { envelope, operation, payload, accepted_at: new Date().toISOString() } }];`,
        },
      },
      {
        id: "a7000000-0000-4000-8000-000000000003",
        name: "Respond Accepted",
        type: "n8n-nodes-base.respondToWebhook",
        typeVersion: 1.1,
        position: [520, -160],
        parameters: {
          respondWith: "json",
          responseBody:
            "={{ { accepted: true, operation: $json.operation, executionId: $execution.id } }}",
          options: {},
        },
      },
      driveHttpNode({
        id: "a7000000-0000-4000-8000-000000000010",
        name: "Drive Manage HTTP",
        position: [520, 120],
        method: "GET",
        url: "={{ $json.operation === 'list' ? 'https://www.googleapis.com/drive/v3/files' : ('https://www.googleapis.com/drive/v3/files/' + ($json.payload.drive_file_id || '')) }}",
        query: [
          {
            name: "q",
            value:
              "={{ $json.operation === 'list' ? ('appProperties has { key=\\'aiwp_client_id\\' and value=\\'' + ($json.envelope.client_id || $json.payload.client_id) + '\\' } and trashed = false') : '' }}",
          },
          {
            name: "fields",
            value:
              "={{ $json.operation === 'list' ? 'files(id,name,mimeType,appProperties,webViewLink)' : 'id,name,mimeType,appProperties,webViewLink,size' }}",
          },
          { name: "supportsAllDrives", value: "true" },
          { name: "includeItemsFromAllDrives", value: "true" },
        ],
      }),
      {
        id: "a7000000-0000-4000-8000-000000000004",
        name: "Build Manage Callback",
        type: "n8n-nodes-base.code",
        typeVersion: 2,
        position: [780, 120],
        parameters: { jsCode: buildCode },
      },
      signNode("a7000000-0000-4000-8000-000000000005-sign", [1020, 120], signCode),
      callbackHttpNode("a7000000-0000-4000-8000-000000000005", [1260, 120]),
      {
        id: "a7000000-0000-4000-8000-000000000006",
        name: "Notes",
        type: "n8n-nodes-base.stickyNote",
        typeVersion: 1,
        position: [-60, -280],
        parameters: {
          content:
            "## AIWP Google Drive File Management (live)\nlist/metadata via Drive API. Downloads remain private (no public ACL).\nBind credential: **Google Drive account**.",
          height: 200,
          width: 420,
        },
      },
    ],
    connections: {
      Webhook: {
        main: [[{ node: "Validate Manage Request", type: "main", index: 0 }]],
      },
      "Validate Manage Request": {
        main: [
          [
            { node: "Respond Accepted", type: "main", index: 0 },
            { node: "Drive Manage HTTP", type: "main", index: 0 },
          ],
        ],
      },
      "Drive Manage HTTP": {
        main: [[{ node: "Build Manage Callback", type: "main", index: 0 }]],
      },
      "Build Manage Callback": {
        main: [[{ node: "Sign Callback Next.js", type: "main", index: 0 }]],
      },
      "Sign Callback Next.js": {
        main: [[{ node: "Callback Next.js", type: "main", index: 0 }]],
      },
    },
    settings: { executionOrder: "v1" },
    meta: {
      aiwp: {
        workflowKey: "06-google-drive-file-management",
        schemaVersion: "1.0.0",
        targetN8nVersion: "1.72.x",
        webhookPath: "aiwp/google-drive-file-management",
        driveLive: true,
        dependsOn: ["00-error-handler"],
      },
    },
    tags: [{ name: "aiwp-drive" }],
  };
}

function build07(signCode) {
  const assembleCode = `const envelope = $('Validate Reconcile Envelope').first().json.envelope;
const payload = envelope.payload || {};
const clientId = envelope.client_id;
const required = payload.required_folder_keys || ${JSON.stringify(DRIVE_FOLDER_KEYS)};
const search = $input.first().json || {};
const files = Array.isArray(search.files) ? search.files : [];
const folders = {};
let parentId = payload.existing_parent_folder_id || null;
for (const f of files) {
  const props = f.appProperties || {};
  if (props.aiwp_client_id !== clientId) continue;
  const key = props.aiwp_folder_key || '';
  if (!key || key === 'root') parentId = parentId || f.id;
  else folders[key] = f.id;
}
const missing = required.filter((k) => !folders[k]);
const ok = Boolean(parentId);
return [{ json: {
  event_id: envelope.event_id,
  event_type: 'drive.reconcile',
  schema_version: '1.0.0',
  client_id: clientId,
  correlation_id: envelope.correlation_id,
  idempotency_key: envelope.idempotency_key,
  timestamp: new Date().toISOString(),
  status: ok ? 'succeeded' : 'failed',
  n8n_execution_id: $execution.id,
  error: ok ? undefined : { code: 'DRIVE_RECONCILE_NO_PARENT', message: 'No parent folder found for client' },
  result: {
    parent_folder_id: parentId,
    folders,
    shared_drive_id: null,
    missing_folder_keys: missing,
    partial_failure: ok && missing.length > 0,
    note: 'Reconciliation uses appProperties.aiwp_client_id — never folder names.'
  }
}}];`;

  return {
    name: "AIWP 07 Google Drive Reconciliation",
    active: false,
    nodes: [
      {
        id: "b8000000-0000-4000-8000-000000000001",
        name: "Webhook",
        type: "n8n-nodes-base.webhook",
        typeVersion: 2,
        position: [0, 0],
        webhookId: "b8000000-0000-4000-8000-0000000000dd",
        parameters: {
          httpMethod: "POST",
          path: "aiwp/google-drive-reconciliation",
          responseMode: "responseNode",
          options: {},
        },
      },
      {
        id: "b8000000-0000-4000-8000-000000000002",
        name: "Validate Reconcile Envelope",
        type: "n8n-nodes-base.code",
        typeVersion: 2,
        position: [260, 0],
        parameters: {
          jsCode: `const root = $input.first().json;
const body = root.body || root;
const required = ['event_id','event_type','schema_version','client_id','correlation_id','idempotency_key','timestamp','payload'];
for (const key of required) {
  if (body[key] === undefined || body[key] === null || body[key] === '') {
    throw new Error('Missing envelope field: ' + key);
  }
}
if (body.event_type !== 'drive.reconcile') throw new Error('Unexpected event_type');
return [{ json: { envelope: body, accepted_at: new Date().toISOString() } }];`,
        },
      },
      {
        id: "b8000000-0000-4000-8000-000000000003",
        name: "Respond Accepted",
        type: "n8n-nodes-base.respondToWebhook",
        typeVersion: 1.1,
        position: [520, -160],
        parameters: {
          respondWith: "json",
          responseBody:
            "={{ { accepted: true, event_id: $json.envelope.event_id, executionId: $execution.id } }}",
          options: {},
        },
      },
      driveHttpNode({
        id: "b8000000-0000-4000-8000-000000000010",
        name: "Search Client Folders",
        position: [520, 120],
        method: "GET",
        url: "https://www.googleapis.com/drive/v3/files",
        query: [
          {
            name: "q",
            value:
              "={{ 'appProperties has { key=\"aiwp_client_id\" and value=\"' + $json.envelope.client_id + '\" } and mimeType = \"application/vnd.google-apps.folder\" and trashed = false' }}",
          },
          {
            name: "fields",
            value: "files(id,name,appProperties,parents,mimeType)",
          },
          { name: "pageSize", value: "100" },
          { name: "supportsAllDrives", value: "true" },
          { name: "includeItemsFromAllDrives", value: "true" },
        ],
      }),
      {
        id: "b8000000-0000-4000-8000-000000000004",
        name: "Build Reconcile Result",
        type: "n8n-nodes-base.code",
        typeVersion: 2,
        position: [780, 120],
        parameters: { jsCode: assembleCode },
      },
      signNode("b8000000-0000-4000-8000-000000000005-sign", [1020, 120], signCode),
      callbackHttpNode("b8000000-0000-4000-8000-000000000005", [1260, 120]),
      {
        id: "b8000000-0000-4000-8000-000000000006",
        name: "Notes",
        type: "n8n-nodes-base.stickyNote",
        typeVersion: 1,
        position: [-60, -280],
        parameters: {
          content:
            "## AIWP Google Drive Reconciliation (live)\nSearches appProperties.aiwp_client_id and repairs folder map via callback.\nBind credential: **Google Drive account**.",
          height: 200,
          width: 420,
        },
      },
    ],
    connections: {
      Webhook: {
        main: [[{ node: "Validate Reconcile Envelope", type: "main", index: 0 }]],
      },
      "Validate Reconcile Envelope": {
        main: [
          [
            { node: "Respond Accepted", type: "main", index: 0 },
            { node: "Search Client Folders", type: "main", index: 0 },
          ],
        ],
      },
      "Search Client Folders": {
        main: [[{ node: "Build Reconcile Result", type: "main", index: 0 }]],
      },
      "Build Reconcile Result": {
        main: [[{ node: "Sign Callback Next.js", type: "main", index: 0 }]],
      },
      "Sign Callback Next.js": {
        main: [[{ node: "Callback Next.js", type: "main", index: 0 }]],
      },
    },
    settings: { executionOrder: "v1" },
    meta: {
      aiwp: {
        workflowKey: "07-google-drive-reconciliation",
        schemaVersion: "1.0.0",
        targetN8nVersion: "1.72.x",
        webhookPath: "aiwp/google-drive-reconciliation",
        driveLive: true,
        dependsOn: ["00-error-handler"],
      },
    },
    tags: [{ name: "aiwp-drive" }],
  };
}

const sign04 = readSignCode("04-google-drive-provisioning.json");
const files = {
  "04-google-drive-provisioning.json": build04(sign04),
  "05-google-drive-file-upload.json": build05(readSignCode("05-google-drive-file-upload.json")),
  "06-google-drive-file-management.json": build06(
    readSignCode("06-google-drive-file-management.json"),
  ),
  "07-google-drive-reconciliation.json": build07(
    readSignCode("07-google-drive-reconciliation.json"),
  ),
};

for (const [name, wf] of Object.entries(files)) {
  const target = path.join(workflowsDir, name);
  fs.writeFileSync(target, JSON.stringify(wf, null, 2) + "\n");
  console.log("wrote", name, "nodes=", wf.nodes.length);
}

console.log("Done. Next: bind-live-secrets + replace live workflows; select Google Drive credential on Drive HTTP nodes if needed.");
