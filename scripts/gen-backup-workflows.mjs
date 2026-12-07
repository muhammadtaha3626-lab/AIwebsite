/**
 * Regenerates Phase 16 workflows 43–48 only.
 * Does not touch 00–42.
 */
import fs from "node:fs";
import path from "node:path";

const dir = path.resolve("n8n/workflows");

const signCode = `const input = $input.first().json;
const { rawBody: _a, signature: _b, ...payload } = input;
if (!payload.timestamp) payload.timestamp = new Date().toISOString();
const secret = $env.AIWP_HMAC_SECRET;
if (!secret) throw new Error('AIWP_HMAC_SECRET env is not set on n8n');
const rawBody = JSON.stringify(payload);
const encoder = new TextEncoder();
const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
const sigBuf = await crypto.subtle.sign('HMAC', key, encoder.encode(\`\${payload.timestamp}.\${rawBody}\`));
const signature = Array.from(new Uint8Array(sigBuf)).map((b) => b.toString(16).padStart(2, '0')).join('');
return [{ json: { ...payload, rawBody, signature } }];`;

const verifyInboundCode = `const root = $input.first().json;
const headers = root.headers || {};
const lower = {};
for (const [k, v] of Object.entries(headers)) lower[String(k).toLowerCase()] = v;
const signature = lower['x-aiwp-signature'];
const timestamp = lower['x-aiwp-timestamp'];
const secret = $env.AIWP_HMAC_SECRET;
if (!secret) throw new Error('AIWP_HMAC_SECRET env is not set on n8n');
if (!signature || !timestamp) throw new Error('Missing inbound HMAC headers (x-aiwp-signature / x-aiwp-timestamp)');
const skewMs = 5 * 60 * 1000;
const ts = Date.parse(timestamp);
if (Number.isNaN(ts) || Math.abs(Date.now() - ts) > skewMs) throw new Error('Inbound timestamp outside skew window');
const bodyObj = root.body !== undefined ? root.body : root;
const rawBody = typeof bodyObj === 'string' ? bodyObj : JSON.stringify(bodyObj);
const encoder = new TextEncoder();
const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
const sigBuf = await crypto.subtle.sign('HMAC', key, encoder.encode(\`\${timestamp}.\${rawBody}\`));
const expected = Array.from(new Uint8Array(sigBuf)).map((b) => b.toString(16).padStart(2, '0')).join('');
if (expected.length !== String(signature).length) throw new Error('Invalid inbound HMAC signature');
const a = encoder.encode(expected);
const b = encoder.encode(String(signature));
let ok = a.length === b.length;
if (ok) { let diff = 0; for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i]; ok = diff === 0; }
if (!ok) throw new Error('Invalid inbound HMAC signature');
return [{ json: root }];`;

const uuidCheck = `const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function assertUuid(value, label) {
  if (value == null) return;
  if (!UUID.test(String(value))) throw new Error(label + ' must be a UUID');
}
function requireUuid(value, label) {
  if (!value || !UUID.test(String(value))) throw new Error(label + ' must be a UUID');
}
function newUuid() {
  return crypto.randomUUID();
}
`;

function httpCallbackNode(base) {
  return {
    id: `${base}06`,
    name: "Callback Next.js",
    type: "n8n-nodes-base.httpRequest",
    typeVersion: 4.2,
    position: [1300, 120],
    parameters: {
      method: "POST",
      url: "={{ $env.AIWP_CALLBACK_BASE_URL }}/api/webhooks/n8n/callback",
      sendHeaders: true,
      headerParameters: {
        parameters: [
          { name: "content-type", value: "application/json" },
          { name: "x-aiwp-timestamp", value: "={{ $json.timestamp }}" },
          {
            name: "x-aiwp-correlation-id",
            value: "={{ $json.correlation_id }}",
          },
          { name: "x-aiwp-signature", value: "={{ $json.signature }}" },
        ],
      },
      sendBody: true,
      specifyBody: "raw",
      options: {
        timeout: 20000,
        batching: { batch: {} },
        response: { response: { neverError: false } },
      },
      rawContentType: "application/json",
      body: "={{ $json.rawBody }}",
    },
    retryOnFail: true,
    maxTries: 3,
    waitBetweenTries: 2000,
  };
}

function baseNodes(base, route, validateJs, resultJs, opts = {}) {
  const nodes = [
    {
      id: `${base}01`,
      name: "Webhook",
      type: "n8n-nodes-base.webhook",
      typeVersion: 2,
      position: [0, 0],
      webhookId: `${base}f1`,
      parameters: {
        httpMethod: "POST",
        path: route,
        responseMode: "responseNode",
        options: {},
      },
    },
    {
      id: `${base}01b`,
      name: "Verify Inbound HMAC",
      type: "n8n-nodes-base.code",
      typeVersion: 2,
      position: [220, 0],
      parameters: { jsCode: verifyInboundCode },
    },
    {
      id: `${base}02`,
      name: "Validate",
      type: "n8n-nodes-base.code",
      typeVersion: 2,
      position: [440, 0],
      parameters: { jsCode: validateJs },
    },
    {
      id: `${base}03`,
      name: "Respond Accepted",
      type: "n8n-nodes-base.respondToWebhook",
      typeVersion: 1.1,
      position: [700, -140],
      parameters: {
        respondWith: "json",
        responseBody:
          "={{ { accepted: true, executionId: $execution.id } }}",
        options: {},
      },
    },
    {
      id: `${base}04`,
      name: "Build Callback",
      type: "n8n-nodes-base.code",
      typeVersion: 2,
      position: [700, 120],
      parameters: { jsCode: resultJs },
    },
    {
      id: `${base}05-sign`,
      name: "Sign Callback Next.js",
      type: "n8n-nodes-base.code",
      typeVersion: 2,
      position: [980, 120],
      parameters: { jsCode: signCode },
    },
    httpCallbackNode(base),
    {
      id: `${base}08`,
      name: "Notes",
      type: "n8n-nodes-base.stickyNote",
      typeVersion: 1,
      position: [-320, -40],
      parameters: {
        content:
          opts.note ||
          "## AIWP backup/monitoring\n- Inactive until activated\n- Bind AIWP_HMAC_SECRET + AIWP_CALLBACK_BASE_URL\n- After import, set Error Workflow to `00-error-handler`\n- Do not invent live backup success; AIWP_BACKUP_LIVE=true only after real steps wired\n- No AI nodes",
        width: 300,
        height: 220,
      },
    },
  ];

  const connections = {
    Webhook: {
      main: [[{ node: "Verify Inbound HMAC", type: "main", index: 0 }]],
    },
    "Verify Inbound HMAC": {
      main: [[{ node: "Validate", type: "main", index: 0 }]],
    },
    Validate: {
      main: [
        [
          { node: "Respond Accepted", type: "main", index: 0 },
          { node: "Build Callback", type: "main", index: 0 },
        ],
      ],
    },
    "Build Callback": {
      main: [[{ node: "Sign Callback Next.js", type: "main", index: 0 }]],
    },
    "Sign Callback Next.js": {
      main: [[{ node: "Callback Next.js", type: "main", index: 0 }]],
    },
  };

  if (opts.schedule) {
    nodes.push(
      {
        id: `${base}00`,
        name: "Schedule Trigger",
        type: "n8n-nodes-base.scheduleTrigger",
        typeVersion: 1.2,
        position: [0, 280],
        parameters: {
          rule: {
            interval: [
              { field: "cronExpression", expression: opts.schedule },
            ],
          },
        },
      },
      {
        id: `${base}00b`,
        name: "Schedule Guard",
        type: "n8n-nodes-base.code",
        typeVersion: 2,
        position: [280, 280],
        parameters: {
          jsCode: `const envKey = ${JSON.stringify(opts.scheduleEnqueueEnv || "AIWP_SCHEDULE_ENQUEUE_URL")};
const enqueue = $env[envKey] || $env.AIWP_SCHEDULE_ENQUEUE_URL;
if (!enqueue) {
  throw new Error('Schedule tick blocked: set ' + envKey + ' (or AIWP_SCHEDULE_ENQUEUE_URL) to a Next.js enqueue endpoint, or disable Schedule Trigger. Refusing to invent execution success.');
}
return [{ json: { enqueue_url: enqueue, triggered_at: new Date().toISOString(), source: 'schedule' } }];`,
        },
      },
      {
        id: `${base}00c`,
        name: "Enqueue Next.js",
        type: "n8n-nodes-base.httpRequest",
        typeVersion: 4.2,
        position: [560, 280],
        parameters: {
          method: "POST",
          url: "={{ $json.enqueue_url }}",
          sendHeaders: true,
          headerParameters: {
            parameters: [
              { name: "content-type", value: "application/json" },
              {
                name: "x-aiwp-schedule",
                value: "={{ $workflow.name }}",
              },
            ],
          },
          sendBody: true,
          specifyBody: "json",
          jsonBody:
            "={{ { source: 'n8n-schedule', workflow: $workflow.name, triggered_at: $json.triggered_at } }}",
          options: { timeout: 20000 },
        },
        retryOnFail: true,
        maxTries: 3,
        waitBetweenTries: 2000,
      },
    );
    connections["Schedule Trigger"] = {
      main: [[{ node: "Schedule Guard", type: "main", index: 0 }]],
    };
    connections["Schedule Guard"] = {
      main: [[{ node: "Enqueue Next.js", type: "main", index: 0 }]],
    };
  }

  return { nodes, connections };
}

function wf(key, name, route, eventType, validateJs, resultJs, opts = {}) {
  const id = key.replace(/\D/g, "").padStart(2, "0");
  const base = `e${id}00000-0000-4000-8000-0000000000`;
  const { nodes, connections } = baseNodes(
    base,
    route,
    validateJs,
    resultJs,
    opts,
  );
  return {
    name,
    active: false,
    isArchived: false,
    nodes,
    connections,
    settings: {
      executionOrder: "v1",
    },
    meta: {
      aiwp: {
        workflowKey: key,
        schemaVersion: "1.0.0",
        targetN8nVersion: "1.72.x",
        webhookPath: route,
        eventType,
        scheduled: Boolean(opts.schedule),
        errorWorkflow: "Bind to 00-error-handler after import (ID assigned by n8n)",
        importOrderHint: opts.importOrder || null,
      },
    },
    tags: [{ name: "aiwp-backups-monitoring" }],
  };
}

const liveGate = `const live = String($env.AIWP_BACKUP_LIVE || '').toLowerCase() === 'true';`;

const defs = [
  [
    "43-scheduled-website-backup",
    "AIWP 43 Scheduled Website Backup",
    "aiwp/scheduled-website-backup",
    "backup.website",
    `${uuidCheck}
const root = $input.first().json;
const body = root.body || root;
if (body.event_type !== 'backup.website') throw new Error('Unexpected event_type');
requireUuid(body.event_id, 'event_id');
assertUuid(body.client_id, 'client_id');
assertUuid(body.project_id, 'project_id');
if (!body.idempotency_key || String(body.idempotency_key).length < 8) throw new Error('idempotency_key required (min 8)');
const p = body.payload || {};
requireUuid(p.backup_id, 'backup_id');
if (!p.backup_type) throw new Error('backup_type required');
assertUuid(p.website_id, 'website_id');
return [{ json: { envelope: body } }];`,
    `${liveGate}
const envelope = $input.first().json.envelope;
const p = envelope.payload || {};
return [{ json: {
  event_id: envelope.event_id,
  event_type: 'backup.website',
  schema_version: '1.0.0',
  client_id: envelope.client_id ?? null,
  project_id: envelope.project_id ?? null,
  correlation_id: envelope.correlation_id,
  idempotency_key: envelope.idempotency_key,
  timestamp: new Date().toISOString(),
  status: live ? 'succeeded' : 'failed',
  n8n_execution_id: String($execution.id),
  error: live ? null : { message: 'Backup execution not_configured in n8n. Set AIWP_BACKUP_LIVE=true only after real backup steps are wired.' },
  result: {
    backup_id: p.backup_id,
    backup_type: p.backup_type,
    website_id: p.website_id || null,
    checksum_sha256: p.checksum_sha256 || null,
    size_bytes: p.size_bytes || null,
    manifest: p.manifest || { schemaVersion: '1.0.0', items: [] },
    storage_uri: p.storage_uri || null,
    independent_storage_status: p.independent_storage_status || 'not_configured',
    live_verified: false,
    backup_execution: live ? 'live' : 'not_configured'
  }
}}];`,
    {
      schedule: "0 2 * * *",
      scheduleEnqueueEnv: "AIWP_BACKUP_ENQUEUE_URL",
      importOrder: 3,
      note: "## 43 Website backup\nWebhook: signed inbound HMAC.\nSchedule: requires AIWP_BACKUP_ENQUEUE_URL (no invented backup_id).\nBind error workflow to 00 after import.\nAIWP_BACKUP_LIVE=true only when real backup steps exist.",
    },
  ],
  [
    "44-database-backup",
    "AIWP 44 Database Backup",
    "aiwp/database-backup",
    "backup.database",
    `${uuidCheck}
const root = $input.first().json;
const body = root.body || root;
if (body.event_type !== 'backup.database') throw new Error('Unexpected event_type');
requireUuid(body.event_id, 'event_id');
assertUuid(body.client_id, 'client_id');
assertUuid(body.project_id, 'project_id');
if (!body.idempotency_key || String(body.idempotency_key).length < 8) throw new Error('idempotency_key required (min 8)');
const p = body.payload || {};
requireUuid(p.backup_id, 'backup_id');
return [{ json: { envelope: body } }];`,
    `${liveGate}
const envelope = $input.first().json.envelope;
const p = envelope.payload || {};
return [{ json: {
  event_id: envelope.event_id,
  event_type: 'backup.database',
  schema_version: '1.0.0',
  client_id: envelope.client_id ?? null,
  project_id: envelope.project_id ?? null,
  correlation_id: envelope.correlation_id,
  idempotency_key: envelope.idempotency_key,
  timestamp: new Date().toISOString(),
  status: live ? 'succeeded' : 'failed',
  n8n_execution_id: String($execution.id),
  error: live ? null : { message: 'Database backup execution not_configured in n8n (plan/hosting mechanism not wired).' },
  result: {
    backup_id: p.backup_id,
    backup_type: p.backup_type || 'supabase_database',
    checksum_sha256: p.checksum_sha256 || null,
    size_bytes: p.size_bytes || null,
    manifest: p.manifest || {},
    storage_uri: p.storage_uri || null,
    independent_storage_status: p.independent_storage_status || 'not_configured',
    live_verified: false,
    backup_execution: live ? 'live' : 'not_configured'
  }
}}];`,
    {
      schedule: "0 3 * * 0",
      scheduleEnqueueEnv: "AIWP_BACKUP_ENQUEUE_URL",
      importOrder: 4,
      note: "## 44 Database backup\nUses plan/hosting-supported mechanisms only when AIWP_BACKUP_LIVE=true.\nSchedule requires AIWP_BACKUP_ENQUEUE_URL.",
    },
  ],
  [
    "45-backup-integrity-verification",
    "AIWP 45 Backup Integrity Verification",
    "aiwp/backup-integrity-verification",
    "backup.integrity",
    `${uuidCheck}
const root = $input.first().json;
const body = root.body || root;
if (body.event_type !== 'backup.integrity') throw new Error('Unexpected event_type');
requireUuid(body.event_id, 'event_id');
assertUuid(body.client_id, 'client_id');
assertUuid(body.project_id, 'project_id');
if (!body.idempotency_key || String(body.idempotency_key).length < 8) throw new Error('idempotency_key required (min 8)');
const p = body.payload || {};
requireUuid(p.backup_id, 'backup_id');
if (!p.checksum_sha256 || String(p.checksum_sha256).length < 32) throw new Error('checksum_sha256 required');
return [{ json: { envelope: body } }];`,
    `${liveGate}
const envelope = $input.first().json.envelope;
const p = envelope.payload || {};
return [{ json: {
  event_id: envelope.event_id,
  event_type: 'backup.integrity',
  schema_version: '1.0.0',
  client_id: envelope.client_id ?? null,
  project_id: envelope.project_id ?? null,
  correlation_id: envelope.correlation_id,
  idempotency_key: envelope.idempotency_key,
  timestamp: new Date().toISOString(),
  status: live ? 'succeeded' : 'failed',
  n8n_execution_id: String($execution.id),
  error: live ? null : { message: 'Integrity verification not_configured — refusing to invent verification.ok=true.' },
  result: {
    backup_id: p.backup_id,
    verification: {
      ok: live,
      checksum_sha256: p.checksum_sha256,
      method: 'sha256_manifest',
      live_verified: live
    }
  }
}}];`,
    { importOrder: 5 },
  ],
  [
    "46-backup-recovery",
    "AIWP 46 Backup Recovery",
    "aiwp/backup-recovery",
    "backup.recovery",
    `${uuidCheck}
const root = $input.first().json;
const body = root.body || root;
if (body.event_type !== 'backup.recovery') throw new Error('Unexpected event_type');
requireUuid(body.event_id, 'event_id');
assertUuid(body.client_id, 'client_id');
assertUuid(body.project_id, 'project_id');
if (!body.idempotency_key || String(body.idempotency_key).length < 8) throw new Error('idempotency_key required (min 8)');
const p = body.payload || {};
requireUuid(p.recovery_request_id, 'recovery_request_id');
requireUuid(p.backup_id, 'backup_id');
if (!p.environment) throw new Error('environment required');
if (!['disposable','staging','production'].includes(p.environment)) throw new Error('invalid environment');
return [{ json: { envelope: body } }];`,
    `${liveGate}
const envelope = $input.first().json.envelope;
const p = envelope.payload || {};
return [{ json: {
  event_id: envelope.event_id,
  event_type: 'backup.recovery',
  schema_version: '1.0.0',
  client_id: envelope.client_id ?? null,
  project_id: envelope.project_id ?? null,
  correlation_id: envelope.correlation_id,
  idempotency_key: envelope.idempotency_key,
  timestamp: new Date().toISOString(),
  status: live ? 'succeeded' : 'failed',
  n8n_execution_id: String($execution.id),
  error: live ? null : { message: 'Recovery execution not_configured — restore_verified stays false until disposable restore succeeds.' },
  result: {
    recovery_request_id: p.recovery_request_id,
    backup_id: p.backup_id,
    environment: p.environment,
    restore_verified: false,
    live_verified: false
  }
}}];`,
    { importOrder: 6 },
  ],
  [
    "47-workflow-failure-notification",
    "AIWP 47 Workflow Failure Notification",
    "aiwp/workflow-failure-notification",
    "workflow.failure_notification",
    `${uuidCheck}
const root = $input.first().json;
const body = root.body || root;
if (body.event_type !== 'workflow.failure_notification') throw new Error('Unexpected event_type');
requireUuid(body.event_id, 'event_id');
assertUuid(body.client_id, 'client_id');
assertUuid(body.project_id, 'project_id');
if (!body.idempotency_key || String(body.idempotency_key).length < 8) throw new Error('idempotency_key required (min 8)');
const p = body.payload || {};
assertUuid(p.workflow_run_id, 'workflow_run_id');
if (!p.workflow_run_id && !p.sanitised_message) throw new Error('workflow_run_id or sanitised_message required');
if (p.sanitised_message && /Bearer\\s+|api[_-]?key\\s*=/i.test(String(p.sanitised_message))) {
  throw new Error('sanitised_message appears to contain secrets');
}
return [{ json: { envelope: body } }];`,
    `const envelope = $input.first().json.envelope;
const p = envelope.payload || {};
return [{ json: {
  event_id: envelope.event_id,
  event_type: 'workflow.failure_notification',
  schema_version: '1.0.0',
  client_id: envelope.client_id ?? null,
  project_id: envelope.project_id ?? null,
  correlation_id: envelope.correlation_id,
  idempotency_key: envelope.idempotency_key,
  timestamp: new Date().toISOString(),
  status: 'succeeded',
  n8n_execution_id: String($execution.id),
  result: {
    workflow_run_id: p.workflow_run_id || null,
    workflow_key: p.workflow_key || 'unknown',
    sanitised_message: p.sanitised_message || 'Workflow failed',
    note: 'Notification delivery ack only. Never include raw workflow payloads.'
  }
}}];`,
    {
      importOrder: 2,
      note: "## 47 Failure notification\nNo AI nodes. Rejects unsanitised secret-like messages.\nBind error workflow to 00 after import.",
    },
  ],
  [
    "48-integration-health-monitor",
    "AIWP 48 Integration Health Monitor",
    "aiwp/integration-health-monitor",
    "integration.health_monitor",
    `${uuidCheck}
const root = $input.first().json;
const body = root.body || root;
if (body.event_type !== 'integration.health_monitor') throw new Error('Unexpected event_type');
requireUuid(body.event_id, 'event_id');
assertUuid(body.client_id, 'client_id');
assertUuid(body.project_id, 'project_id');
if (!body.idempotency_key || String(body.idempotency_key).length < 8) throw new Error('idempotency_key required (min 8)');
return [{ json: { envelope: body } }];`,
    `const envelope = $input.first().json.envelope;
const p = envelope.payload || {};
const keys = Array.isArray(p.integrations) && p.integrations.length
  ? p.integrations
  : ['n8n','supabase','google_drive','wordpress','backup_s3','qa_runner'];
return [{ json: {
  event_id: envelope.event_id,
  event_type: 'integration.health_monitor',
  schema_version: '1.0.0',
  client_id: null,
  project_id: null,
  correlation_id: envelope.correlation_id,
  idempotency_key: envelope.idempotency_key,
  timestamp: new Date().toISOString(),
  status: 'succeeded',
  n8n_execution_id: String($execution.id),
  result: {
    checks: keys.map((k) => ({
      integration_key: k,
      display_name: k,
      status: 'not_configured',
      live_verified: false,
      note: 'Probe stub — do not claim healthy until live-verified'
    }))
  }
}}];`,
    {
      schedule: "0 */6 * * *",
      scheduleEnqueueEnv: "AIWP_HEALTH_ENQUEUE_URL",
      importOrder: 7,
      note: "## 48 Health monitor\nReports not_configured until live probes exist.\nSchedule requires AIWP_HEALTH_ENQUEUE_URL (or disable).",
    },
  ],
];

for (const d of defs) {
  const [key, name, route, eventType, validateJs, resultJs, opts] = d;
  fs.writeFileSync(
    path.join(dir, `${key}.json`),
    JSON.stringify(wf(key, name, route, eventType, validateJs, resultJs, opts), null, 2),
  );
  console.log("wrote", key);
}
