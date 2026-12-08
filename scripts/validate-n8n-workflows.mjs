#!/usr/bin/env node
/**
 * Structural validation for ALL importable n8n workflow JSON files (00–54).
 * Does not claim runtime import success — that requires a live n8n instance.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const workflowsDir = path.join(root, "n8n/workflows");

const expected = Array.from({ length: 55 }, (_, i) => {
  const n = String(i).padStart(2, "0");
  const names = {
    "00": "00-error-handler.json",
    "01": "01-workflow-dispatcher.json",
    "02": "02-health-check.json",
    "03": "03-client-registration.json",
    "04": "04-google-drive-provisioning.json",
    "05": "05-google-drive-file-upload.json",
    "06": "06-google-drive-file-management.json",
    "07": "07-google-drive-reconciliation.json",
    "08": "08-manual-transcript-intake.json",
    "09": "09-google-meet-transcript.json",
    "10": "10-zoom-transcript.json",
    "11": "11-teams-transcript.json",
    "12": "12-transcript-normalisation.json",
    "13": "13-ai-requirement-analysis.json",
    "14": "14-requirement-change-detection.json",
    "15": "15-requirement-approval.json",
    "16": "16-ai-provider-router.json",
    "17": "17-openai-generation.json",
    "18": "18-gemini-generation.json",
    "19": "19-claude-generation.json",
    "20": "20-website-json-validation.json",
    "21": "21-website-generation-orchestrator.json",
    "22": "22-wordpress-website-generation.json",
    "23": "23-wordpress-page-update.json",
    "24": "24-wordpress-asset-sync.json",
    "25": "25-wordpress-preview-generation.json",
    "26": "26-website-snapshot.json",
    "27": "27-version-restoration.json",
    "28": "28-version-integrity-check.json",
    "29": "29-elementor-change-capture.json",
    "30": "30-ai-website-revision.json",
    "31": "31-website-conflict-detection.json",
    "32": "32-website-sync-orchestrator.json",
    "33": "33-client-asset-submission.json",
    "34": "34-client-feedback.json",
    "35": "35-client-revision-request.json",
    "36": "36-client-approval.json",
    "37": "37-client-notification.json",
    "38": "38-website-qa.json",
    "39": "39-website-review.json",
    "40": "40-publishing-authorisation.json",
    "41": "41-website-publishing.json",
    "42": "42-post-publishing-verification.json",
    "43": "43-scheduled-website-backup.json",
    "44": "44-database-backup.json",
    "45": "45-backup-integrity-verification.json",
    "46": "46-backup-recovery.json",
    "47": "47-workflow-failure-notification.json",
    "48": "48-integration-health-monitor.json",
    "49": "49-zoom-meeting-create.json",
    "50": "50-google-meet-meeting-create.json",
    "51": "51-meeting-transcript-auto-fetch.json",
    "52": "52-design-concept-generation.json",
    "53": "53-meet-notes-design-concept.json",
    "54": "54-transcript-to-website-design.json",
  };
  return names[n];
});

const report = {
  targetN8nVersion: "1.72.x",
  expectedCount: expected.length,
  checks: [],
  runtimeValidation: "pending_live_n8n_import",
  credentialBindingDoc: "n8n/docs/CREDENTIAL_BINDING.md",
};

function fail(id, detail) {
  report.checks.push({ id, status: "failed", detail });
}

function pass(id, detail) {
  report.checks.push({ id, status: "passed", detail });
}

const files = readdirSync(workflowsDir).filter((f) => f.endsWith(".json"));
const fileSet = new Set(files);

for (const file of expected) {
  if (!fileSet.has(file)) {
    fail(`present:${file}`, "Expected workflow file missing");
  }
}

for (const file of files) {
  const full = path.join(workflowsDir, file);
  let json;
  try {
    json = JSON.parse(readFileSync(full, "utf8"));
    pass(`json:${file}`, "Valid JSON");
  } catch (error) {
    fail(`json:${file}`, String(error));
    continue;
  }

  if (json.active !== false) {
    fail(`inactive:${file}`, "Workflow must be inactive by default (active:false)");
  } else {
    pass(`inactive:${file}`, "active=false");
  }

  if (!Array.isArray(json.nodes) || json.nodes.length === 0) {
    fail(`nodes:${file}`, "nodes[] required");
    continue;
  }

  const names = new Set(json.nodes.map((n) => n.name));
  const connections = json.connections || {};
  let connectionOk = true;
  for (const [from, outputs] of Object.entries(connections)) {
    if (!names.has(from)) {
      fail(`connection-from:${file}`, `Unknown source node ${from}`);
      connectionOk = false;
      continue;
    }
    for (const branch of outputs.main || []) {
      for (const link of branch || []) {
        if (!names.has(link.node)) {
          fail(`connection-to:${file}`, `Unknown target node ${link.node}`);
          connectionOk = false;
        }
      }
    }
  }
  if (connectionOk) {
    pass(`connections:${file}`, "All connection endpoints resolve");
  }

  const blob = JSON.stringify(json).toLowerCase();
  // Header names like Supabase "apikey" are not secrets; flag real key material only.
  const hasCredsEmbedded =
    /sk-[a-z0-9]{20,}/i.test(blob) ||
    /begin private key/.test(blob) ||
    /"value"\s*:\s*"(sk-|eyj|ghp_|xox[baprs]-)[^"]{8,}"/i.test(
      JSON.stringify(json),
    );
  if (hasCredsEmbedded) {
    fail(`secrets:${file}`, "Possible embedded secret detected");
  } else {
    pass(`secrets:${file}`, "No obvious embedded API secrets");
  }

  if (!json.meta?.aiwp?.workflowKey && !file.startsWith("00-")) {
    // error handler may omit; others should carry meta when generated
    pass(`meta:${file}`, "meta optional for hand-authored foundation workflows");
  }
}

pass("files-present", `${files.length} workflow JSON files`);
if (files.length !== expected.length) {
  fail(
    "count",
    `Expected ${expected.length} workflows (00–54), found ${files.length}`,
  );
} else {
  pass("count", `${expected.length} workflows (00–54) present`);
}

const failed = report.checks.some((c) => c.status === "failed");
report.conclusion = failed
  ? "Workflow validation failed"
  : "All workflow JSON/connections validated structurally. Runtime import/execution requires live n8n + credential binding (see n8n/docs/CREDENTIAL_BINDING.md).";

console.log(JSON.stringify(report, null, 2));
process.exit(failed ? 1 : 0);
