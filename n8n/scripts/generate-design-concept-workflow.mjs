#!/usr/bin/env node
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const sign = readFileSync(path.join(root, "n8n/docs/SIGN_CALLBACK_CODE.js"), "utf8");

const buildJs = `const root = $input.first().json;
const body = root.body || root;
if (body.event_type !== 'design.concept.generate') throw new Error('Unexpected event_type');
if (!body.client_id) throw new Error('client_id required');
const p = body.payload || {};
if (!p.design_concept_id) throw new Error('design_concept_id required');
if (!p.transcript_id) throw new Error('transcript_id required');
const excerpt = String(p.transcript_excerpt || '').slice(0, 800);
const safe = excerpt.replace(/[<&>]/g, (c) => ({'<':'&lt;','>':'&gt;','&':'&amp;'}[c]));
const title = 'Website design concept';
const summary = 'Stub concept from Google Meet transcript (replace with live Claude + Playwright render).';
const html = '<!doctype html><html><head><meta charset="utf-8"/><title>'+title+'</title><style>body{margin:0;font-family:Georgia,serif;background:#0f172a;color:#f8fafc}header{padding:48px 40px;background:linear-gradient(135deg,#0ea5e9,#0369a1)}h1{margin:0;font-size:48px}p{max-width:640px;line-height:1.5}main{padding:40px;display:grid;gap:24px;grid-template-columns:repeat(auto-fit,minmax(220px,1fr))}section{background:#1e293b;border-radius:16px;padding:24px}.cta{display:inline-block;margin-top:16px;padding:12px 20px;background:#fbbf24;color:#111;border-radius:999px;text-decoration:none;font-weight:700}.note{opacity:.75;font-size:14px}</style></head><body><header><h1>'+title+'</h1><p>Generated for client review from a Google Meet transcript.</p><a class="cta" href="#">Contact us</a><p class="note">Transcript excerpt (untrusted): '+safe+'</p></header><main><section><h2>Services</h2><p>Clarify offerings with the client.</p></section><section><h2>About</h2><p>Placeholder — do not invent facts.</p></section><section><h2>Contact</h2><p>Form placeholder only.</p></section></main></body></html>';
function svgDataUrl(label, w, h) {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#0ea5e9"/><stop offset="1" stop-color="#0369a1"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/><rect x="40" y="40" width="'+(w-80)+'" height="'+(h-80)+'" rx="24" fill="#0f172a" opacity="0.35"/><text x="50%" y="46%" text-anchor="middle" fill="#f8fafc" font-family="Georgia,serif" font-size="36">'+label+'</text><text x="50%" y="54%" text-anchor="middle" fill="#e2e8f0" font-family="sans-serif" font-size="18">Stub preview — not live Claude PNG</text></svg>';
  // n8n Code node: Buffer may be unavailable; use btoa on binary string
  const bytes = [];
  for (let i = 0; i < svg.length; i++) bytes.push(svg.charCodeAt(i) & 0xff);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return 'data:image/svg+xml;base64,' + btoa(bin);
}
const desktop = svgDataUrl('Desktop concept', 1440, 900);
const mobile = svgDataUrl('Mobile concept', 390, 844);
const timestamp = new Date().toISOString();
return [{ json: {
  event_id: body.event_id,
  event_type: 'design.concept.ready',
  schema_version: '1.0.0',
  client_id: body.client_id,
  project_id: body.project_id ?? null,
  correlation_id: body.correlation_id,
  idempotency_key: body.idempotency_key,
  timestamp,
  status: 'succeeded',
  n8n_execution_id: $execution.id,
  result: {
    design_concept_id: p.design_concept_id,
    meeting_id: p.meeting_id || null,
    transcript_id: p.transcript_id,
    title,
    summary,
    prototype_html: html,
    desktop_preview_data_url: desktop,
    mobile_preview_data_url: mobile,
    render_mode: 'stub',
    live_ai: false,
    model: p.model || 'claude-sonnet-4-5',
    content_hash: p.content_hash || null,
    design_spec: { layout: 'hero-services-about-contact', viewport: ['desktop','mobile'], note: 'Stub until Anthropic + /render-html live' },
    note: 'Replace Build Design Concept with credentialed Claude + qa-runner /render-html. Claude does not return native PNGs.'
  }
}}];`;

const validateJs = `const root = $input.first().json;
const body = root.body || root;
if (body.event_type !== 'design.concept.generate') throw new Error('Unexpected event_type');
if (!body.client_id) throw new Error('client_id required');
const p = body.payload || {};
if (!p.design_concept_id) throw new Error('design_concept_id required');
if (!p.transcript_id) throw new Error('transcript_id required');
return [{ json: { envelope: body } }];`;

const wf = {
  name: "AIWP 52 Design Concept Generation",
  active: false,
  isArchived: false,
  nodes: [
    {
      id: "d5200000-0000-4000-8000-000000000001",
      name: "Webhook",
      type: "n8n-nodes-base.webhook",
      typeVersion: 2,
      position: [0, 0],
      webhookId: "d5200000-0000-4000-8000-0000000000f1",
      parameters: {
        httpMethod: "POST",
        path: "aiwp/design-concept-generation",
        responseMode: "responseNode",
        options: {},
      },
    },
    {
      id: "d5200000-0000-4000-8000-000000000002",
      name: "Validate Design Concept",
      type: "n8n-nodes-base.code",
      typeVersion: 2,
      position: [260, 0],
      parameters: { jsCode: validateJs },
    },
    {
      id: "d5200000-0000-4000-8000-000000000003",
      name: "Respond Accepted",
      type: "n8n-nodes-base.respondToWebhook",
      typeVersion: 1.1,
      position: [520, -120],
      parameters: {
        respondWith: "json",
        responseBody:
          "={{ { accepted: true, design_concept_id: $json.envelope.payload.design_concept_id, executionId: $execution.id, live_ai: false } }}",
        options: {},
      },
    },
    {
      id: "d5200000-0000-4000-8000-000000000004",
      name: "Build Design Concept",
      type: "n8n-nodes-base.code",
      typeVersion: 2,
      position: [520, 120],
      parameters: { jsCode: buildJs },
      notes:
        "Stub HTML + SVG preview. Replace with Claude + Playwright render.",
    },
    {
      id: "d5200000-0000-4000-8000-000000000005-sign",
      name: "Sign Callback Next.js",
      type: "n8n-nodes-base.code",
      typeVersion: 2,
      position: [780, 120],
      parameters: { jsCode: sign },
      notesInFlow: true,
      notes: "Paste HMAC secret.",
    },
    {
      id: "d5200000-0000-4000-8000-000000000006",
      name: "Callback Next.js",
      type: "n8n-nodes-base.httpRequest",
      typeVersion: 4.2,
      position: [1040, 120],
      parameters: {
        method: "POST",
        url: "https://hurled-gerbil-promptly.ngrok-free.dev/api/webhooks/n8n/callback",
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
            { name: "ngrok-skip-browser-warning", value: "true" },
          ],
        },
        sendBody: true,
        specifyBody: "raw",
        options: { timeout: 15000 },
        rawContentType: "application/json",
        body: "={{ $json.rawBody }}",
      },
    },
    {
      id: "d5200000-0000-4000-8000-000000000007",
      name: "Notes",
      type: "n8n-nodes-base.stickyNote",
      typeVersion: 1,
      position: [-40, -260],
      parameters: {
        content:
          "## Design Concept (Meet → PNG)\nTriggered only from new Google Meet transcript ingest.\nClaude via n8n → HTML prototype → Playwright PNGs.\nStub until Anthropic + qa-runner /render-html verified.",
        height: 200,
        width: 400,
      },
    },
  ],
  connections: {
    Webhook: {
      main: [[{ node: "Validate Design Concept", type: "main", index: 0 }]],
    },
    "Validate Design Concept": {
      main: [
        [
          { node: "Respond Accepted", type: "main", index: 0 },
          { node: "Build Design Concept", type: "main", index: 0 },
        ],
      ],
    },
    "Build Design Concept": {
      main: [[{ node: "Sign Callback Next.js", type: "main", index: 0 }]],
    },
    "Sign Callback Next.js": {
      main: [[{ node: "Callback Next.js", type: "main", index: 0 }]],
    },
  },
  settings: { executionOrder: "v1", errorWorkflow: "" },
  meta: {
    aiwp: {
      workflowKey: "52-design-concept-generation",
      schemaVersion: "1.0.0",
      targetN8nVersion: "1.72.x",
      webhookPath: "aiwp/design-concept-generation",
    },
  },
  tags: [{ name: "aiwp-design-concept" }],
};

const out = path.join(root, "n8n/workflows/52-design-concept-generation.json");
writeFileSync(out, JSON.stringify(wf, null, 2));
console.log("wrote", out);
