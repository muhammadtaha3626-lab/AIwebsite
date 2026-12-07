/**
 * Align transcript provider workflows (09–11) with 00-error-handler signing:
 * this n8n host blocks $env in Code nodes and has no Web Crypto.
 */
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..", "workflows");
const err = JSON.parse(
  fs.readFileSync(path.join(root, "00-error-handler.json"), "utf8"),
);
const signNode = err.nodes.find((n) => n.name === "Sign Callback");
if (!signNode) throw new Error("Sign Callback missing in 00-error-handler");
const signCode = signNode.parameters.jsCode;

const targets = [
  {
    file: "10-zoom-transcript.json",
    event: "transcript.provider.zoom",
    boundConst: "ZOOM_TRANSCRIPTS_BOUND",
    reason:
      "Zoom automatic transcripts not_configured — verify Zoom account plan, cloud recording/transcript permissions, and participant consent before enabling.",
    provider: "zoom",
    sticky: [
      "## Zoom Transcripts",
      "**KEEP DISABLED** until Zoom plan/API + consent verified.",
      "Cloud recording transcripts are not guaranteed for every meeting.",
      "Sign Callback: paste N8N_WEBHOOK_HMAC_SECRET (host blocks $env / Web Crypto).",
      "See n8n/docs/TRANSCRIPT_PROVIDERS.md",
    ].join("\n"),
  },
  {
    file: "09-google-meet-transcript.json",
    event: "transcript.provider.google_meet",
    boundConst: "GOOGLE_MEET_TRANSCRIPTS_BOUND",
    reason:
      "Google Meet automatic transcripts not_configured — verify Workspace permissions, Meet transcription settings, and participant consent before enabling.",
    provider: "google_meet",
    sticky: [
      "## Google Meet Transcripts",
      "**KEEP DISABLED** until Workspace permissions + consent verified.",
      "Not every Meet produces a transcript.",
      "Match clients via verified participant emails only.",
      "Sign Callback: paste N8N_WEBHOOK_HMAC_SECRET (host blocks $env / Web Crypto).",
      "See n8n/docs/TRANSCRIPT_PROVIDERS.md",
    ].join("\n"),
  },
  {
    file: "11-teams-transcript.json",
    event: "transcript.provider.teams",
    boundConst: "TEAMS_TRANSCRIPTS_BOUND",
    reason:
      "Microsoft Teams automatic transcripts not_configured — verify Graph permissions, Teams transcription policy, and participant consent before enabling.",
    provider: "teams",
    sticky: [
      "## Teams Transcripts",
      "**KEEP DISABLED** until Graph permissions + consent verified.",
      "Not every meeting produces a transcript.",
      "Sign Callback: paste N8N_WEBHOOK_HMAC_SECRET (host blocks $env / Web Crypto).",
      "See n8n/docs/TRANSCRIPT_PROVIDERS.md",
    ].join("\n"),
  },
];

function escapeJsSingle(str) {
  return str.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

for (const t of targets) {
  const filePath = path.join(root, t.file);
  const wf = JSON.parse(fs.readFileSync(filePath, "utf8"));
  const guard = wf.nodes.find((n) => n.name === "Guard Not Configured");
  const sign = wf.nodes.find(
    (n) => n.name === "Sign Callback Next.js" || n.name === "Sign Callback",
  );
  const notes = wf.nodes.find((n) => n.name === "Notes");
  const respond = wf.nodes.find((n) => n.name === "Respond Accepted");
  if (!guard || !sign || !respond) {
    throw new Error(`required nodes missing in ${t.file}`);
  }

  const reasonEsc = escapeJsSingle(t.reason);
  guard.parameters.jsCode = [
    "const root = $input.first().json;",
    "const body = root.body || root;",
    `if (body.event_type !== '${t.event}') throw new Error('Unexpected event_type');`,
    "// Do not read $env — this host blocks env access in Code nodes.",
    "// Set to 'true' in n8n UI only after live provider verification.",
    `const ${t.boundConst} = 'false';`,
    `const bound = ${t.boundConst} === 'true';`,
    "if (!bound) {",
    "  return [{ json: {",
    "    envelope: body,",
    "    blocked: true,",
    `    reason: '${reasonEsc}',`,
    "    response: {",
    "      accepted: true,",
    "      blocked: true,",
    `      provider: '${t.provider}',`,
    `      reason: '${reasonEsc}',`,
    "    },",
    "  }}];",
    "}",
    "return [{ json: {",
    "  envelope: body,",
    "  blocked: false,",
    `  response: { accepted: true, blocked: false, provider: '${t.provider}' },`,
    "}}];",
  ].join("\n");

  respond.parameters.responseBody = `={{ Object.assign({}, $json.response || { accepted: true, blocked: $json.blocked, provider: '${t.provider}' }, { executionId: $execution.id }) }}`;

  sign.name = "Sign Callback Next.js";
  sign.parameters.jsCode = signCode;
  sign.notesInFlow = true;
  sign.notes =
    "HMAC-SHA256 hex over `${timestamp}.${rawBody}` in plain JavaScript. Paste N8N_WEBHOOK_HMAC_SECRET into the secret constant in this node. This sandbox has no Web Crypto and blocks $env.";

  if (notes) {
    notes.parameters.content = t.sticky;
    notes.parameters.height = 240;
  }

  fs.writeFileSync(filePath, `${JSON.stringify(wf, null, 2)}\n`);
  console.log(`patched ${t.file}`);
}
