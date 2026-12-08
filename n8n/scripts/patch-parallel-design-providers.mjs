/**
 * Patch AIWP 53 / workflow 54 for parallel Claude + ChatGPT + Gemini design concepts.
 * Run: node n8n/scripts/patch-parallel-design-providers.mjs
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "workflows");
const path = join(root, "54-transcript-to-website-design.json");
const wf = JSON.parse(readFileSync(path, "utf8"));

function node(name) {
  const n = wf.nodes.find((x) => x.name === name);
  if (!n) throw new Error(`Missing node: ${name}`);
  return n;
}

wf.meta = {
  description:
    "Transcript → requirements → parallel Claude/ChatGPT/Gemini design concepts → PNG → Design Review. Approve one; siblings are superseded in the dashboard.",
};

// --- Load Runtime Config: add OpenAI + Gemini keys/models ---
const config = node("Load Runtime Config");
const assignments = config.parameters.assignments.assignments;
const byName = new Map(assignments.map((a) => [a.name, a]));
function upsertAssignment(id, name, value) {
  if (byName.has(name)) {
    byName.get(name).value = value;
    return;
  }
  const row = { id, name, value, type: "string" };
  assignments.push(row);
  byName.set(name, row);
}
upsertAssignment(
  "a9",
  "openaiApiKey",
  "={{ $vars.OPENAI_API_KEY || $env.OPENAI_API_KEY || '' }}",
);
upsertAssignment(
  "a10",
  "openaiModel",
  "={{ $vars.OPENAI_DESIGN_MODEL || $env.OPENAI_DESIGN_MODEL || $vars.OPENAI_MODEL || $env.OPENAI_MODEL || 'gpt-4.1' }}",
);
upsertAssignment(
  "a11",
  "geminiApiKey",
  "={{ $vars.GEMINI_API_KEY || $env.GEMINI_API_KEY || $vars.GOOGLE_AI_API_KEY || $env.GOOGLE_AI_API_KEY || '' }}",
);
upsertAssignment(
  "a12",
  "geminiModel",
  "={{ $vars.GEMINI_DESIGN_MODEL || $env.GEMINI_DESIGN_MODEL || $vars.GEMINI_MODEL || $env.GEMINI_MODEL || 'gemini-2.0-flash' }}",
);

// --- Validate: parse provider + fan-out / single-run flags ---
node("Validate Transcript Payload").parameters.jsCode = `const root = $input.first().json;
const body = root.body || root;
const clientEmail = String(body.clientEmail || body.client_email || '').trim().toLowerCase();
const clientFolderId = String(body.clientFolderId || body.drive_client_folder_id || body.driveFolderId || '').trim();
const transcriptFileId = String(body.transcriptFileId || body.savedDriveFileId || body.drive_transcript_file_id || '').trim();
const transcriptFileName = String(body.transcriptFileName || body.savedFileName || 'Meeting transcript').trim();
if (!clientEmail) throw new Error('clientEmail required');
if (!clientFolderId) throw new Error('clientFolderId required');
if (!transcriptFileId) throw new Error('transcriptFileId required');

function normalizeProvider(value) {
  const raw = String(value || '').trim().toLowerCase();
  if (!raw) return null;
  if (raw === 'anthropic' || raw === 'claude') return 'anthropic';
  if (raw === 'openai' || raw === 'gpt' || raw === 'chatgpt') return 'openai';
  if (raw === 'gemini' || raw === 'google' || raw === 'google_gemini') return 'gemini';
  return null;
}

const designProvider = normalizeProvider(body.designProvider || body.design_provider || body.nextProvider);
const skipParallelFanout = body.skipParallelFanout === true || body.skip_parallel_fanout === true;
const approveExisting = body.approveExisting === true || body.forceApprovePackage === true;
const regenerate = body.regenerate === true || body.forceRegenerate === true;
const cfg = $('Load Runtime Config').first().json;

return [{ json: {
  clientEmail,
  clientFolderId,
  transcriptFileId,
  transcriptFileName,
  meetingId: body.meetingId || body.meeting_id || null,
  projectId: body.projectId || body.project_id || null,
  clientId: body.clientId || body.client_id || null,
  generationsFolderId: body.generationsFolderId || body.generations_folder_id || null,
  brandFolderId: body.brandFolderId || body.brand_folder_id || null,
  logosFolderId: body.logosFolderId || body.logos_folder_id || null,
  imagesFolderId: body.imagesFolderId || body.images_folder_id || null,
  contentFolderId: body.contentFolderId || body.content_folder_id || null,
  testimonialsFolderId: body.testimonialsFolderId || body.testimonials_folder_id || null,
  supabaseUrl: body.supabaseUrl || null,
  appBaseUrl: String(body.appBaseUrl || cfg.appBaseUrl || '').replace(/\\/$/, ''),
  renderServiceUrl: String(cfg.renderServiceUrl || '').replace(/\\/$/, ''),
  anthropicModel: cfg.anthropicModel || 'claude-sonnet-4-5',
  openaiModel: cfg.openaiModel || 'gpt-4.1',
  geminiModel: cfg.geminiModel || 'gemini-2.0-flash',
  designProvider,
  skipParallelFanout,
  approveExisting,
  regenerate,
  rejectionFeedback: body.rejectionFeedback || body.feedback || null,
  previousConceptId: body.previousConceptId || body.parentConceptId || null,
  previousPrototypeHtml: body.previousPrototypeHtml || body.prototypeHtml || null,
  rawTriggerBody: body,
}}];`;

// --- Fan Out Three Providers (new node) ---
const fanOutCode = `const ctx = items[0].json;
const cfg = $('Load Runtime Config').first().json;
const providers = ['anthropic', 'openai', 'gemini'];
const providerLabels = { anthropic: 'Claude', openai: 'ChatGPT', gemini: 'Gemini' };

// Single-provider runs: explicit provider, regenerate, or approve/package.
if (ctx.designProvider || ctx.skipParallelFanout || ctx.approveExisting || ctx.regenerate) {
  const designProvider = ctx.designProvider || 'anthropic';
  return [{ json: {
    ...ctx,
    designProvider,
    providerLabel: providerLabels[designProvider] || designProvider,
    skip: false,
    parallelFanoutParent: false,
  }}];
}

const base = String(cfg.n8nBaseUrl || '').replace(/\\/$/, '');
if (!base) {
  throw new Error('n8nBaseUrl missing — cannot fan out Claude/ChatGPT/Gemini design runs');
}

const body = ctx.rawTriggerBody && typeof ctx.rawTriggerBody === 'object' ? ctx.rawTriggerBody : {};
const shared = {
  ...body,
  clientEmail: ctx.clientEmail,
  clientFolderId: ctx.clientFolderId,
  transcriptFileId: ctx.transcriptFileId,
  transcriptFileName: ctx.transcriptFileName,
  meetingId: ctx.meetingId,
  projectId: ctx.projectId,
  clientId: ctx.clientId,
  generationsFolderId: ctx.generationsFolderId,
  brandFolderId: ctx.brandFolderId,
  logosFolderId: ctx.logosFolderId,
  imagesFolderId: ctx.imagesFolderId,
  contentFolderId: ctx.contentFolderId,
  testimonialsFolderId: ctx.testimonialsFolderId,
  skipParallelFanout: true,
};

const results = [];
for (const designProvider of providers) {
  try {
    const res = await this.helpers.httpRequest({
      method: 'POST',
      url: base + '/webhook/aiwp/transcript-to-website-design',
      headers: {
        'content-type': 'application/json',
        'ngrok-skip-browser-warning': 'true',
      },
      body: { ...shared, designProvider },
      json: true,
    });
    results.push({ designProvider, ok: true, response: res });
  } catch (error) {
    results.push({
      designProvider,
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

return [{ json: {
  ...ctx,
  skip: true,
  parallelFanoutParent: true,
  fanoutResults: results,
  reason: 'Fanned out to Claude, ChatGPT, and Gemini',
}}];`;

let fanOut = wf.nodes.find((x) => x.name === "Fan Out Three Providers");
if (!fanOut) {
  fanOut = {
    typeVersion: 2,
    position: [600, 300],
    id: "w53-fanout-providers",
    name: "Fan Out Three Providers",
    type: "n8n-nodes-base.code",
    parameters: { jsCode: fanOutCode },
  };
  wf.nodes.push(fanOut);
} else {
  fanOut.parameters.jsCode = fanOutCode;
}

let shouldContinue = wf.nodes.find((x) => x.name === "Should Continue After Fanout?");
if (!shouldContinue) {
  shouldContinue = {
    typeVersion: 2,
    position: [780, 300],
    id: "w53-fanout-if",
    name: "Should Continue After Fanout?",
    type: "n8n-nodes-base.if",
    parameters: {
      conditions: {
        options: { caseSensitive: true, leftValue: "", typeValidation: "strict" },
        conditions: [
          {
            id: "continue-child",
            leftValue: "={{ $json.skip }}",
            rightValue: true,
            operator: { type: "boolean", operation: "notEquals" },
          },
        ],
        combinator: "and",
      },
      options: {},
    },
  };
  wf.nodes.push(shouldContinue);
}

// Rewire Validate → Respond + Fan Out; Fan Out → IF → Identify Client
wf.connections["Validate Transcript Payload"] = {
  main: [
    [
      { node: "Respond Accepted", type: "main", index: 0 },
      { node: "Fan Out Three Providers", type: "main", index: 0 },
    ],
  ],
};
wf.connections["Fan Out Three Providers"] = {
  main: [[{ node: "Should Continue After Fanout?", type: "main", index: 0 }]],
};
wf.connections["Should Continue After Fanout?"] = {
  main: [[{ node: "Identify Client", type: "main", index: 0 }], []],
};

// --- Dedupe: per transcript + provider ---
const check = node("Check Existing Design");
check.parameters.queryParameters.parameters = [
  {
    name: "drive_transcript_file_id",
    value: "=eq.{{ $json.transcriptFileId }}",
  },
  {
    name: "provider",
    value: "=eq.{{ $json.designProvider }}",
  },
  {
    name: "select",
    value: "id,status,design_version_label,provider",
  },
  {
    name: "limit",
    value: "5",
  },
];

node("Merge Dedupe State").parameters.jsCode = `const ctx = $('Prepare Client Context').first().json;
const rows = Array.isArray($input.first().json) ? $input.first().json : [];
const provider = ctx.designProvider || 'anthropic';
const active = rows.find((r) =>
  ['generating','rendering','awaiting_approval','approved','ready'].includes(r.status) &&
  (!r.provider || r.provider === provider)
);
if (active && !ctx.regenerate && !ctx.approveExisting) {
  return [{ json: {
    ...ctx,
    skip: true,
    reason: 'Transcript already has ' + provider + ' design ' + (active.design_version_label || active.id),
    existingDesignId: active.id,
  }}];
}
return [{ json: { ...ctx, skip: false } }];`;

// --- Multi-provider design generation (replace Claude-only node body; keep name for connections) ---
node("Claude Website Design Generation").parameters.jsCode = `const ctx = items[0].json;
const cfg = $('Load Runtime Config').first().json;
const provider = ctx.designProvider || 'anthropic';
const providerLabels = { anthropic: 'Claude', openai: 'ChatGPT', gemini: 'Gemini' };
const providerLabel = providerLabels[provider] || provider;

const system = 'You are a professional website designer and UI/UX specialist. Generate a SINGLE self-contained HTML document with embedded CSS that visually prototypes the proposed website (header, nav, hero, sections, CTAs, footer). No external scripts or network assets. Do not invent factual business claims beyond the requirements JSON. Return ONLY the HTML document. Make the visual direction distinctive for this AI agent so reviewers can tell concepts apart.';
const userPayload = {
  task: 'Create lightweight visual website prototype HTML/CSS for PNG screenshotting',
  designAgent: providerLabel,
  requirements: ctx.requirements,
  clientEmail: ctx.clientEmail,
  assets: ctx.clientAssets,
};
if (ctx.rejectionFeedback) userPayload.revisionNotes = ctx.rejectionFeedback;
if (ctx.previousPrototypeHtml) {
  userPayload.previousPrototypeHtml = String(ctx.previousPrototypeHtml).slice(0, 50000);
  userPayload.task = 'Revise the previous prototype using rejection feedback; keep unchanged sections stable';
}
const user = JSON.stringify(userPayload, null, 2);

function stubHtml(title, agent) {
  return '<!doctype html><html><head><meta charset="utf-8"/><title>' + title + '</title><style>body{margin:0;font-family:Georgia,serif;background:#0b1220;color:#f8fafc}header{padding:56px 40px;background:linear-gradient(135deg,#0ea5e9,#0369a1)}h1{margin:0;font-size:48px}nav{display:flex;gap:16px;padding:16px 40px;background:#020617}nav span{opacity:.85}main{padding:40px;display:grid;gap:24px;grid-template-columns:repeat(auto-fit,minmax(220px,1fr))}section{background:#111827;border-radius:16px;padding:24px}.cta{display:inline-block;margin-top:16px;padding:12px 20px;background:#fbbf24;color:#111;border-radius:999px;text-decoration:none;font-weight:700}footer{padding:32px 40px;opacity:.7}</style></head><body><nav><span>Home</span><span>Services</span><span>About</span><span>Contact</span></nav><header><h1>' + title + '</h1><p>Concept from ' + agent + ' (stub until API key is configured in n8n).</p><a class="cta" href="#">Contact us</a></header><main><section><h2>Services</h2><p>Derived from meeting discussion.</p></section><section><h2>About</h2><p>No invented business facts.</p></section><section><h2>Contact</h2><p>Form placeholder.</p></section></main><footer>Design preview only — not production code.</footer></body></html>';
}

function cleanHtml(text) {
  let html = String(text || '').replace(/\`\`\`html\\s*/i, '').replace(/\`\`\`\\s*$/i, '').trim();
  if (!/^<!doctype html>/i.test(html) && !/^<html/i.test(html)) {
    html = '<!doctype html><html><head><meta charset="utf-8"/></head><body>' + html + '</body></html>';
  }
  return html;
}

let html;
let liveAi = false;
let model = ctx.anthropicModel || 'claude-sonnet-4-5';
const title = (ctx.requirements && ctx.requirements.business_name) || 'Website design concept';

try {
  if (provider === 'openai') {
    const apiKey = String(cfg.openaiApiKey || '').trim();
    model = ctx.openaiModel || cfg.openaiModel || 'gpt-4.1';
    if (!apiKey) {
      html = stubHtml(title, providerLabel);
    } else {
      const resp = await this.helpers.httpRequest({
        method: 'POST',
        url: 'https://api.openai.com/v1/chat/completions',
        headers: {
          'content-type': 'application/json',
          Authorization: 'Bearer ' + apiKey,
        },
        body: {
          model,
          temperature: 0.5,
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: user },
          ],
        },
        json: true,
      });
      html = cleanHtml(resp.choices?.[0]?.message?.content || '');
      liveAi = true;
    }
  } else if (provider === 'gemini') {
    const apiKey = String(cfg.geminiApiKey || '').trim();
    model = ctx.geminiModel || cfg.geminiModel || 'gemini-2.0-flash';
    if (!apiKey) {
      html = stubHtml(title, providerLabel);
    } else {
      const resp = await this.helpers.httpRequest({
        method: 'POST',
        url: 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent?key=' + encodeURIComponent(apiKey),
        headers: { 'content-type': 'application/json' },
        body: {
          contents: [{ role: 'user', parts: [{ text: system + '\\n\\n' + user }] }],
          generationConfig: { temperature: 0.5 },
        },
        json: true,
      });
      const text = (resp.candidates || [])
        .flatMap((c) => (c.content && c.content.parts) || [])
        .map((p) => p.text || '')
        .join('\\n');
      html = cleanHtml(text);
      liveAi = true;
    }
  } else {
    const apiKey = String(cfg.anthropicApiKey || '').trim();
    model = ctx.anthropicModel || cfg.anthropicModel || 'claude-sonnet-4-5';
    if (!apiKey) {
      html = stubHtml(title, providerLabel);
    } else {
      const resp = await this.helpers.httpRequest({
        method: 'POST',
        url: 'https://api.anthropic.com/v1/messages',
        headers: {
          'content-type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: {
          model,
          max_tokens: 4000,
          temperature: 0.4,
          system,
          messages: [{ role: 'user', content: user }],
        },
        json: true,
      });
      const text = (resp.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('\\n');
      html = cleanHtml(text);
      liveAi = true;
    }
  }
} catch (error) {
  html = stubHtml(title, providerLabel);
  liveAi = false;
  ctx.designError = error instanceof Error ? error.message : String(error);
}

return [{ json: {
  ...ctx,
  designProvider: provider,
  providerLabel,
  model,
  prototypeHtml: html,
  liveAi,
}}];`;

// Rename display via description only — keep node name for graph stability.
node("Claude Website Design Generation").notes =
  "Generates HTML prototype via Claude, ChatGPT, or Gemini based on designProvider.";

// --- Save Design To Drive: provider-suffixed folder + provider in spec ---
node("Save Design To Drive").parameters.jsCode = `const ctx = items[0].json;
const supabaseUrl = String($('Load Runtime Config').first().json.supabaseUrl || ctx.supabaseUrl || '').replace(/\\/$/, '');
const supabaseKey = String($('Load Runtime Config').first().json.supabaseKey || '');
const provider = ctx.designProvider || 'anthropic';
const providerLabel = ctx.providerLabel || ({ anthropic: 'Claude', openai: 'ChatGPT', gemini: 'Gemini' }[provider] || provider);
const providerSlug = providerLabel.replace(/[^A-Za-z0-9]+/g, '');

let versionNumber = 1;
try {
  const listed = await this.helpers.httpRequestWithAuthentication.call(this, 'googleDriveOAuth2Api', {
    method: 'GET',
    url: 'https://www.googleapis.com/drive/v3/files',
    qs: {
      q: "'" + ctx.generationsFolderId + "' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false",
      pageSize: 100,
      fields: 'files(id,name)',
      supportsAllDrives: true,
      includeItemsFromAllDrives: true,
    },
    json: true,
  });
  const nums = (listed.files || []).map((f) => {
    const m = String(f.name || '').match(/Design_V(\\d+)/i);
    return m ? parseInt(m[1], 10) : 0;
  });
  versionNumber = (nums.length ? Math.max(...nums) : 0) + 1;
} catch (e) {
  versionNumber = 1;
}
const label = 'Design_V' + String(versionNumber).padStart(3, '0') + '_' + providerSlug;

const folder = await this.helpers.httpRequestWithAuthentication.call(this, 'googleDriveOAuth2Api', {
  method: 'POST',
  url: 'https://www.googleapis.com/drive/v3/files?supportsAllDrives=true',
  body: {
    name: label,
    mimeType: 'application/vnd.google-apps.folder',
    parents: [ctx.generationsFolderId],
  },
  json: true,
});

const designFolderId = folder.id;
const spec = {
  version: label,
  version_number: versionNumber,
  provider,
  provider_label: providerLabel,
  model: ctx.model || null,
  client_email: ctx.clientEmail,
  meeting_id: ctx.meetingId,
  project_id: ctx.projectId,
  transcript_file_id: ctx.transcriptFileId,
  transcript_file_name: ctx.transcriptFileName,
  requirements: ctx.requirements,
  render_mode: ctx.renderMode,
  live_ai: ctx.liveAi,
  generated_at: new Date().toISOString(),
};

async function uploadMultipart(name, mimeType, content) {
  const boundary = 'aiwp53_' + Date.now();
  const meta = JSON.stringify({ name, parents: [designFolderId] });
  const body =
    '--' + boundary + '\\r\\n' +
    'Content-Type: application/json; charset=UTF-8\\r\\n\\r\\n' +
    meta + '\\r\\n' +
    '--' + boundary + '\\r\\n' +
    'Content-Type: ' + mimeType + '\\r\\n\\r\\n' +
    content + '\\r\\n' +
    '--' + boundary + '--';
  return this.helpers.httpRequestWithAuthentication.call(this, 'googleDriveOAuth2Api', {
    method: 'POST',
    url: 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true',
    headers: { 'Content-Type': 'multipart/related; boundary=' + boundary },
    body,
    json: true,
  });
}

const htmlFile = await uploadMultipart.call(this, 'prototype.html', 'text/html', ctx.prototypeHtml);
const specFile = await uploadMultipart.call(this, 'design-specification.json', 'application/json', JSON.stringify(spec, null, 2));

let pngFileId = null;
const dataUrl = ctx.desktopPreviewDataUrl || '';
const b64 = dataUrl.includes('base64,') ? dataUrl.split('base64,')[1] : null;
if (b64 && !dataUrl.startsWith('data:image/svg')) {
  const binary = Buffer.from(b64, 'base64');
  const boundary = 'aiwp53png_' + Date.now();
  const meta = JSON.stringify({ name: 'website-design.png', parents: [designFolderId] });
  try {
    const bodyBuf = Buffer.concat([
      Buffer.from('--' + boundary + '\\r\\nContent-Type: application/json; charset=UTF-8\\r\\n\\r\\n' + meta + '\\r\\n--' + boundary + '\\r\\nContent-Type: image/png\\r\\n\\r\\n', 'utf8'),
      binary,
      Buffer.from('\\r\\n--' + boundary + '--', 'utf8'),
    ]);
    const pngRes = await this.helpers.httpRequestWithAuthentication.call(this, 'googleDriveOAuth2Api', {
      method: 'POST',
      url: 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true',
      headers: { 'Content-Type': 'multipart/related; boundary=' + boundary },
      body: bodyBuf,
      json: true,
    });
    pngFileId = pngRes.id;
  } catch (e) {
    pngFileId = null;
  }
}

if (supabaseUrl && supabaseKey && ctx.resolvedClientId) {
  try {
    await this.helpers.httpRequest({
      method: 'POST',
      url: supabaseUrl + '/rest/v1/files',
      headers: {
        apikey: supabaseKey,
        Authorization: 'Bearer ' + supabaseKey,
        Prefer: 'resolution=merge-duplicates,return=minimal',
        'Content-Type': 'application/json',
      },
      qs: { on_conflict: 'drive_file_id' },
      body: {
        client_id: ctx.resolvedClientId,
        meeting_id: ctx.meetingId,
        drive_file_id: designFolderId,
        drive_folder_id: ctx.generationsFolderId,
        file_name: label,
        mime_type: 'application/vnd.google-apps.folder',
        category: 'website_generation',
      },
      json: true,
    });
  } catch (e) {}
}

return [{ json: {
  ...ctx,
  designVersionLabel: label,
  versionNumber,
  driveDesignFolderId: designFolderId,
  driveHtmlFileId: htmlFile.id,
  driveSpecFileId: specFile.id,
  drivePngFileId: pngFileId,
  designSpec: spec,
  title: (ctx.requirements && ctx.requirements.business_name) || ('Website design concept · ' + providerLabel),
  summary: (ctx.requirements && ctx.requirements.website_purpose) || ('Design concept from ' + providerLabel),
}}];`;

// --- Callback includes provider ---
node("Build Dashboard Callback").parameters.jsCode = `const ctx = items[0].json;
const resumeUrl = ctx.resumeUrl || null;
function uuidv4() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  const bytes = new Uint8Array(16);
  for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  return hex.slice(0, 8) + '-' + hex.slice(8, 12) + '-' + hex.slice(12, 16) + '-' + hex.slice(16, 20) + '-' + hex.slice(20);
}
const eventId = uuidv4();
const timestamp = new Date().toISOString();
const provider = ctx.designProvider || 'anthropic';
const providerLabel = ctx.providerLabel || provider;
const contentHash = [
  ctx.transcriptFileId,
  ctx.designVersionLabel,
  provider,
  String((ctx.prototypeHtml || '').length),
].join(':');

return [{ json: {
  event_id: eventId,
  event_type: 'design.concept.from_client_drive_transcript',
  schema_version: '1.0.0',
  client_id: null,
  project_id: null,
  correlation_id: eventId,
  idempotency_key: 'aiwp53:' + ctx.transcriptFileId + ':' + provider + ':' + ctx.designVersionLabel,
  timestamp,
  status: 'succeeded',
  n8n_execution_id: String($execution.id || ''),
  result: {
    design_concept_id: ctx.dashboardConceptId || null,
    create_if_missing: true,
    force_new_version: true,
    meeting_id: ctx.meetingId,
    project_id: ctx.projectId,
    client_email: ctx.clientEmail,
    drive_client_folder_id: ctx.clientFolderId,
    drive_transcript_file_id: ctx.transcriptFileId,
    drive_transcript_file_name: ctx.transcriptFileName,
    drive_generation_folder_id: ctx.generationsFolderId,
    drive_design_folder_id: ctx.driveDesignFolderId,
    drive_png_file_id: ctx.drivePngFileId,
    design_version_label: ctx.designVersionLabel,
    version_number: ctx.versionNumber,
    title: ctx.title,
    summary: ctx.summary,
    prototype_html: ctx.prototypeHtml,
    desktop_preview_data_url: ctx.desktopPreviewDataUrl,
    mobile_preview_data_url: ctx.mobilePreviewDataUrl,
    render_mode: ctx.renderMode,
    live_ai: ctx.liveAi,
    model: ctx.model,
    provider,
    design_provider: provider,
    design_provider_label: providerLabel,
    content_hash: contentHash,
    design_spec: ctx.designSpec,
    n8n_resume_url: resumeUrl,
    workflow_status: 'awaiting_approval',
    approval_status: 'pending',
    parent_concept_id: ctx.previousConceptId || null,
    rejection_feedback: ctx.rejectionFeedback || null,
  },
}}];`;

node("Setup Note").parameters.content =
  "## AIWP 53 — Transcript → Website Design (parallel agents)\\n\\n1. Import/activate this workflow\\n2. Attach Google Drive OAuth\\n3. Paste HMAC secret into Sign Callback\\n4. Set env/vars: SUPABASE_*, APP_BASE_URL, ANTHROPIC_API_KEY, OPENAI_API_KEY, GEMINI_API_KEY, RENDER_SERVICE_*\\n5. First webhook (no designProvider) fans out to Claude + ChatGPT + Gemini\\n6. Design Review: maximize/download each; Approve one (siblings superseded)";

node("Respond Accepted").parameters.responseBody =
  "={{ { accepted: true, transcriptFileId: $json.transcriptFileId, clientEmail: $json.clientEmail, designProvider: $json.designProvider || null, executionId: $execution.id } }}";

writeFileSync(path, JSON.stringify(wf, null, 2) + "\n");
console.log("Patched", path);
