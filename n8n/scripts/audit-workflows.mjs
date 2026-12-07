/**
 * Static + live audit of AIWP n8n workflows.
 * Usage: node n8n/scripts/audit-workflows.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const workflowsDir = path.join(__dirname, "..", "workflows");
const baseUrl = process.env.N8N_BASE_URL || "https://n8n.bestechvision.com";

const EVENT_BY_PATH = {
  "aiwp/dispatcher": "workflow.dispatch",
  "aiwp/health-check": "health.check",
  "aiwp/client-registration": "client.registration",
  "aiwp/google-drive-provisioning": "drive.provision",
  "aiwp/google-drive-file-upload": "drive.file.upload",
  "aiwp/google-drive-file-management": "drive.file.manage",
  "aiwp/google-drive-reconciliation": "drive.reconcile",
  "aiwp/manual-transcript-intake": "transcript.manual_intake",
  "aiwp/google-meet-transcript": "transcript.provider.google_meet",
  "aiwp/zoom-transcript": "transcript.provider.zoom",
  "aiwp/teams-transcript": "transcript.provider.teams",
  "aiwp/transcript-normalisation": "transcript.normalise",
  "aiwp/ai-requirement-analysis": "requirements.analyze",
  "aiwp/requirement-change-detection": "requirements.change_detection",
  "aiwp/requirement-approval": "requirements.approval",
  "aiwp/ai-provider-router": "ai.provider.route",
  "aiwp/openai-generation": "ai.generate.openai",
  "aiwp/gemini-generation": "ai.generate.gemini",
  "aiwp/claude-generation": "ai.generate.claude",
  "aiwp/website-json-validation": "website.validate",
  "aiwp/website-generation-orchestrator": "website.generate",
  "aiwp/wordpress-website-generation": "wordpress.website_generate",
  "aiwp/wordpress-page-update": "wordpress.page_update",
  "aiwp/wordpress-asset-sync": "wordpress.asset_sync",
  "aiwp/wordpress-preview-generation": "wordpress.preview",
  "aiwp/website-snapshot": "website.snapshot",
  "aiwp/version-restoration": "website.version_restore",
  "aiwp/version-integrity-check": "website.version_integrity",
  "aiwp/elementor-change-capture": "website.elementor_change",
  "aiwp/ai-website-revision": "website.ai_revision",
  "aiwp/website-conflict-detection": "website.conflict_detection",
  "aiwp/website-sync-orchestrator": "website.sync_orchestrate",
  "aiwp/client-asset-submission": "portal.asset_submission",
  "aiwp/client-feedback": "portal.feedback",
  "aiwp/client-revision-request": "portal.revision_request",
  "aiwp/client-approval": "portal.approval",
  "aiwp/client-notification": "portal.notification",
  "aiwp/website-qa": "website.qa",
  "aiwp/website-review": "website.review",
  "aiwp/publishing-authorisation": "website.publish_authorise",
  "aiwp/website-publishing": "website.publish",
  "aiwp/post-publishing-verification": "website.post_publish_verify",
  "aiwp/scheduled-website-backup": "backup.website",
  "aiwp/database-backup": "backup.database",
  "aiwp/backup-integrity-verification": "backup.integrity",
  "aiwp/backup-recovery": "backup.recovery",
  "aiwp/workflow-failure-notification": "workflow.failure_notify",
  "aiwp/integration-health-monitor": "integration.health_monitor",
};

function analyzeFile(file) {
  const raw = fs.readFileSync(path.join(workflowsDir, file), "utf8");
  const wf = JSON.parse(raw);
  const code = wf.nodes
    .filter((n) => n.type === "n8n-nodes-base.code")
    .map((n) => String(n.parameters?.jsCode || ""))
    .join("\n");
  const httpUrls = wf.nodes
    .filter((n) => n.type === "n8n-nodes-base.httpRequest")
    .map((n) => String(n.parameters?.url || ""));

  const webhook = wf.nodes.find((n) => n.type === "n8n-nodes-base.webhook");
  const webhookPath = webhook?.parameters?.path || null;

  const issues = [];
  if (code.includes("$env.AIWP_HMAC_SECRET") || code.includes("crypto.subtle")) {
    issues.push({
      severity: "critical",
      code: "CODE_ENV_WEBCYPTO",
      cause:
        "Sign/HMAC Code node uses $env.AIWP_HMAC_SECRET and/or crypto.subtle",
      solution:
        "Replace with paste-HMAC Sign Callback pattern from 00-error-handler (host blocks $env + Web Crypto)",
    });
  }
  if (/\$env\.AIWP_[A-Z0-9_]+_BOUND/.test(code) || /\$env\.AIWP_BACKUP_LIVE/.test(code)) {
    issues.push({
      severity: "critical",
      code: "CODE_ENV_FLAG",
      cause: "Code node reads feature flags via $env (blocked on this host)",
      solution:
        "Replace with local constants in the Code node (set 'true' only after live verification)",
    });
  }
  if (code.includes("PASTE_SAME_SECRET_AS_N8N_WEBHOOK_HMAC_SECRET")) {
    issues.push({
      severity: "high",
      code: "HMAC_SECRET_NOT_PASTED",
      cause:
        "Repo JSON has HMAC placeholder; live n8n must paste N8N_WEBHOOK_HMAC_SECRET into Sign Callback",
      solution:
        "Open Sign Callback in n8n UI and paste the same secret used by AIWP 00 Error Handler",
    });
  }
  if (httpUrls.some((u) => u.includes("$env.AIWP_CALLBACK_BASE_URL"))) {
    issues.push({
      severity: "medium",
      code: "CALLBACK_URL_ENV",
      cause: "HTTP callback uses $env.AIWP_CALLBACK_BASE_URL (expressions usually OK)",
      solution:
        "Ensure AIWP_CALLBACK_BASE_URL is set in n8n environment (expressions), not Code nodes",
    });
  }
  if (wf.meta?.aiwp?.disabledUntilConfigured) {
    issues.push({
      severity: "info",
      code: "DISABLED_UNTIL_CONFIGURED",
      cause: "Provider/integration intentionally gated until live verification",
      solution: "Keep blocked until credentials + consent + live test succeed",
    });
  }
  if (wf.active === false) {
    issues.push({
      severity: "info",
      code: "EXPORT_INACTIVE",
      cause: "Exported JSON has active=false (live may differ if Published)",
      solution: "Publish in n8n only after credentials/HMAC are bound",
    });
  }

  return {
    file,
    name: wf.name,
    webhookPath,
    activeInExport: wf.active,
    staticIssues: issues,
  };
}

async function probe(webhookPath, eventType) {
  const id = `audit-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
  const body = {
    event_id: id,
    event_type: eventType,
    schema_version: "1.0.0",
    correlation_id: id,
    idempotency_key: id,
    client_id: null,
    payload: {
      transcript_id: id,
      content_hash: "audit",
      meeting_id: null,
    },
  };
  const url = `${baseUrl.replace(/\/$/, "")}/webhook/${webhookPath}`;
  const started = Date.now();
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
    return {
      webhookPath,
      eventType,
      httpStatus: res.status,
      ms: Date.now() - started,
      bodyEmpty: !text,
      bodyPreview: text.slice(0, 240),
      json,
      class:
        res.status === 404
          ? "not_registered"
          : res.status >= 500
            ? "server_error"
            : res.status === 200 && !text
              ? "empty_200_likely_failed"
              : res.status === 200
                ? "responded"
                : `http_${res.status}`,
    };
  } catch (err) {
    return {
      webhookPath,
      eventType,
      httpStatus: 0,
      ms: Date.now() - started,
      bodyEmpty: true,
      bodyPreview: String(err?.message || err),
      class: "network_error",
    };
  }
}

const files = fs
  .readdirSync(workflowsDir)
  .filter((f) => f.endsWith(".json"))
  .sort();

const staticRows = files.map(analyzeFile);
const webhookRows = staticRows.filter((r) => r.webhookPath);

const live = [];
for (const row of webhookRows) {
  const eventType =
    EVENT_BY_PATH[row.webhookPath] ||
    EVENT_BY_PATH[`aiwp/${row.webhookPath}`] ||
    "unknown";
  const path = row.webhookPath.startsWith("aiwp/")
    ? row.webhookPath
    : `aiwp/${row.webhookPath}`;
  // eslint-disable-next-line no-await-in-loop
  live.push(await probe(path, eventType));
}

const summary = {
  generatedAt: new Date().toISOString(),
  baseUrl,
  totals: {
    workflows: staticRows.length,
    withWebhook: webhookRows.length,
    liveResponded: live.filter((l) => l.class === "responded").length,
    liveEmpty200: live.filter((l) => l.class === "empty_200_likely_failed").length,
    liveNotRegistered: live.filter((l) => l.class === "not_registered").length,
    liveServerError: live.filter((l) => l.class === "server_error").length,
    liveOther: live.filter(
      (l) =>
        !["responded", "empty_200_likely_failed", "not_registered", "server_error"].includes(
          l.class,
        ),
    ).length,
    staticCritical: staticRows.filter((r) =>
      r.staticIssues.some((i) => i.severity === "critical"),
    ).length,
  },
  static: staticRows,
  live,
};

const outPath = path.join(__dirname, "audit-workflows-report.json");
fs.writeFileSync(outPath, JSON.stringify(summary, null, 2));
console.log(JSON.stringify(summary.totals, null, 2));
console.log(`Wrote ${outPath}`);
