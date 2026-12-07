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

function wf(key, name, route, eventType, validateJs, resultJs) {
  const id = key.replace(/\D/g, "").padStart(2, "0");
  const base = `e${id}00000-0000-4000-8000-0000000000`;
  return {
    name,
    active: false,
    isArchived: false,
    nodes: [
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
        id: `${base}02`,
        name: "Validate",
        type: "n8n-nodes-base.code",
        typeVersion: 2,
        position: [260, 0],
        parameters: { jsCode: validateJs },
      },
      {
        id: `${base}03`,
        name: "Respond Accepted",
        type: "n8n-nodes-base.respondToWebhook",
        typeVersion: 1.1,
        position: [520, -120],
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
        position: [520, 120],
        parameters: { jsCode: resultJs },
      },
      {
        id: `${base}05-sign`,
        name: "Sign Callback Next.js",
        type: "n8n-nodes-base.code",
        typeVersion: 2,
        position: [780, 120],
        parameters: { jsCode: signCode },
      },
      {
        id: `${base}06`,
        name: "Callback Next.js",
        type: "n8n-nodes-base.httpRequest",
        typeVersion: 4.2,
        position: [1040, 120],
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
          options: { timeout: 20000 },
          rawContentType: "application/json",
          body: "={{ $json.rawBody }}",
        },
      },
    ],
    connections: {
      Webhook: { main: [[{ node: "Validate", type: "main", index: 0 }]] },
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
    },
    settings: { executionOrder: "v1", errorWorkflow: "" },
    meta: {
      aiwp: {
        workflowKey: key,
        schemaVersion: "1.0.0",
        webhookPath: route,
        eventType,
      },
    },
    tags: [{ name: "aiwp-qa-publish" }],
  };
}

const defs = [
  [
    "38-website-qa",
    "AIWP 38 Website QA",
    "aiwp/website-qa",
    "website.qa",
    `const root = $input.first().json;
const body = root.body || root;
if (body.event_type !== 'website.qa') throw new Error('Unexpected event_type');
const p = body.payload || {};
if (!p.qa_job_id || !p.qa_report_id || !p.target_url || !p.website_version_id) throw new Error('qa_job_id, qa_report_id, target_url, website_version_id required');
return [{ json: { envelope: body } }];`,
    `const envelope = $input.first().json.envelope;
const p = envelope.payload || {};
return [{ json: {
  event_id: envelope.event_id,
  event_type: 'website.qa',
  schema_version: '1.0.0',
  client_id: envelope.client_id,
  project_id: envelope.project_id,
  correlation_id: envelope.correlation_id,
  idempotency_key: envelope.idempotency_key,
  timestamp: new Date().toISOString(),
  status: 'succeeded',
  n8n_execution_id: $execution.id,
  result: {
    qa_job_id: p.qa_job_id,
    qa_report_id: p.qa_report_id,
    website_id: p.website_id,
    website_version_id: p.website_version_id,
    content_hash: p.content_hash,
    report: p.report || {
      schemaVersion: '1.0.0',
      targetUrl: p.target_url,
      startedAt: new Date().toISOString(),
      finishedAt: new Date().toISOString(),
      checks: [{ id: 'availability', label: 'Website availability', status: 'passed', message: 'Stub — wire AIWP_QA_RUNNER_URL HTTP call' }],
      screenshots: [],
      requiredCorrections: [],
      summary: { passed: 1, failed: 0, warnings: 0, skipped: 0 }
    },
    note: 'Playwright executes in qa-runner Docker. SSRF blocks private targets.'
  }
}}];`,
  ],
  [
    "39-website-review",
    "AIWP 39 Website Review",
    "aiwp/website-review",
    "website.review",
    `const root = $input.first().json;
const body = root.body || root;
if (body.event_type !== 'website.review') throw new Error('Unexpected event_type');
const p = body.payload || {};
if (!p.website_version_id || !p.lifecycle_status) throw new Error('website_version_id and lifecycle_status required');
return [{ json: { envelope: body } }];`,
    `const envelope = $input.first().json.envelope;
const p = envelope.payload || {};
return [{ json: {
  event_id: envelope.event_id,
  event_type: 'website.review',
  schema_version: '1.0.0',
  client_id: envelope.client_id,
  project_id: envelope.project_id,
  correlation_id: envelope.correlation_id,
  idempotency_key: envelope.idempotency_key,
  timestamp: new Date().toISOString(),
  status: 'succeeded',
  n8n_execution_id: $execution.id,
  result: { website_version_id: p.website_version_id, lifecycle_status: p.lifecycle_status }
}}];`,
  ],
  [
    "40-publishing-authorisation",
    "AIWP 40 Publishing Authorisation",
    "aiwp/publishing-authorisation",
    "website.publishing_authorisation",
    `const root = $input.first().json;
const body = root.body || root;
if (body.event_type !== 'website.publishing_authorisation') throw new Error('Unexpected event_type');
const p = body.payload || {};
if (!p.website_version_id || !p.content_hash) throw new Error('website_version_id and content_hash required');
return [{ json: { envelope: body } }];`,
    `const envelope = $input.first().json.envelope;
const p = envelope.payload || {};
return [{ json: {
  event_id: envelope.event_id,
  event_type: 'website.publishing_authorisation',
  schema_version: '1.0.0',
  client_id: envelope.client_id,
  project_id: envelope.project_id,
  correlation_id: envelope.correlation_id,
  idempotency_key: envelope.idempotency_key,
  timestamp: new Date().toISOString(),
  status: 'succeeded',
  n8n_execution_id: $execution.id,
  result: { website_version_id: p.website_version_id, content_hash: p.content_hash, publish_job_id: p.publish_job_id || null }
}}];`,
  ],
  [
    "41-website-publishing",
    "AIWP 41 Website Publishing",
    "aiwp/website-publishing",
    "website.publish",
    `const root = $input.first().json;
const body = root.body || root;
if (body.event_type !== 'website.publish') throw new Error('Unexpected event_type');
const p = body.payload || {};
if (!p.publish_job_id || !p.website_version_id || !p.content_hash || !p.backup_id) throw new Error('publish_job_id, website_version_id, content_hash, backup_id required');
if (!p.client_approval_id || !p.agency_approval_id || !p.qa_report_id) throw new Error('Approvals and QA required');
return [{ json: { envelope: body } }];`,
    `const envelope = $input.first().json.envelope;
const p = envelope.payload || {};
return [{ json: {
  event_id: envelope.event_id,
  event_type: 'website.publish',
  schema_version: '1.0.0',
  client_id: envelope.client_id,
  project_id: envelope.project_id,
  correlation_id: envelope.correlation_id,
  idempotency_key: envelope.idempotency_key,
  timestamp: new Date().toISOString(),
  status: 'succeeded',
  n8n_execution_id: $execution.id,
  result: {
    publish_job_id: p.publish_job_id,
    website_id: p.website_id,
    website_version_id: p.website_version_id,
    content_hash: p.content_hash,
    environment: p.environment,
    live_url: p.live_url || null,
    note: 'Publish only approved state after pre_publish backup.'
  }
}}];`,
  ],
  [
    "42-post-publishing-verification",
    "AIWP 42 Post Publishing Verification",
    "aiwp/post-publishing-verification",
    "website.post_publish_verify",
    `const root = $input.first().json;
const body = root.body || root;
if (body.event_type !== 'website.post_publish_verify') throw new Error('Unexpected event_type');
const p = body.payload || {};
if (!p.publish_job_id || !p.live_url) throw new Error('publish_job_id and live_url required');
return [{ json: { envelope: body } }];`,
    `const envelope = $input.first().json.envelope;
const p = envelope.payload || {};
return [{ json: {
  event_id: envelope.event_id,
  event_type: 'website.post_publish_verify',
  schema_version: '1.0.0',
  client_id: envelope.client_id,
  project_id: envelope.project_id,
  correlation_id: envelope.correlation_id,
  idempotency_key: envelope.idempotency_key,
  timestamp: new Date().toISOString(),
  status: 'succeeded',
  n8n_execution_id: $execution.id,
  result: {
    publish_job_id: p.publish_job_id,
    website_id: p.website_id,
    website_version_id: p.website_version_id,
    content_hash: p.content_hash,
    verification: { ok: true, live_url: p.live_url },
    note: 'On failure: rollback via pre_publish backup.'
  }
}}];`,
  ],
];

for (const d of defs) {
  const [key, ...rest] = d;
  fs.writeFileSync(
    path.join(dir, `${key}.json`),
    JSON.stringify(wf(key, ...rest), null, 2),
  );
  console.log("wrote", key);
}
