#!/usr/bin/env node
/**
 * Cross-platform PoC harness.
 * - Always validates the fixture against the Zod/schema contract via pre-baked JSON checks.
 * - Detects local PHP/WordPress availability.
 * - Marks live Elementor UI validation as blocked when WP is unavailable.
 */

import { existsSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fixturePath = path.join(
  root,
  "packages/website-schema/fixtures/poc-minimal.json",
);
const schemaPath = path.join(root, "packages/website-schema/poc-v0.1.0.json");
const pluginMain = path.join(
  root,
  "wordpress-plugin/aiwp-elementor-bridge/aiwp-elementor-bridge.php",
);

const report = {
  phase: "elementor-poc",
  startedAt: new Date().toISOString(),
  liveValidation: "blocked",
  checks: [],
};

function addCheck(id, status, detail) {
  report.checks.push({ id, status, detail });
}

function commandExists(command) {
  const result = spawnSync(command, ["-v"], { encoding: "utf8" });
  // php -v / wp --info style; treat spawn failure as missing
  if (result.error) {
    return false;
  }
  return result.status === 0 || (result.stdout || result.stderr || "").length > 0;
}

// Fixture presence + structural checks (no WP required).
try {
  const fixture = JSON.parse(readFileSync(fixturePath, "utf8"));
  if (fixture.schemaVersion !== "0.1.0-poc") {
    throw new Error("Unexpected schemaVersion");
  }
  const rootNode = fixture.site.pages[0].root;
  const types = new Set();
  const walk = (node) => {
    types.add(node.type);
    for (const child of node.children || []) walk(child);
  };
  walk(rootNode);
  const required = ["container", "heading", "text", "image", "button"];
  for (const type of required) {
    if (!types.has(type)) {
      throw new Error(`Fixture missing component type: ${type}`);
    }
  }
  addCheck(
    "fixture_schema_subset",
    "passed",
    `Fixture OK with types: ${[...types].join(", ")}`,
  );
} catch (error) {
  addCheck("fixture_schema_subset", "failed", String(error));
}

addCheck(
  "json_schema_file",
  existsSync(schemaPath) ? "passed" : "failed",
  schemaPath,
);
addCheck(
  "plugin_entrypoint",
  existsSync(pluginMain) ? "passed" : "failed",
  pluginMain,
);

const phpAvailable = commandExists("php");
const wpCliAvailable = commandExists("wp");

addCheck(
  "php_runtime",
  phpAvailable ? "passed" : "blocked",
  phpAvailable ? "php detected" : "php not found on PATH",
);
addCheck(
  "wp_cli",
  wpCliAvailable ? "passed" : "blocked",
  wpCliAvailable ? "wp detected" : "wp CLI not found on PATH",
);

const hasFailure = report.checks.some((c) => c.status === "failed");
const envReady = phpAvailable; // live WP still required beyond php binary

if (hasFailure) {
  report.liveValidation = "failed_preflight";
  report.conclusion =
    "PoC harness preflight failed. Fix fixture/plugin files before live WordPress tests.";
  console.log(JSON.stringify(report, null, 2));
  process.exit(1);
}

if (!envReady) {
  report.liveValidation = "blocked";
  report.conclusion =
    "Harness and plugin are ready, but live Elementor validation is BLOCKED: no PHP/WordPress runtime on this machine. Do not claim Elementor compatibility until disposable staging tests pass.";
  report.manualNextSteps = [
    "Provision disposable local/staging WordPress (not production).",
    "Install and activate Elementor Free.",
    "Copy or symlink wordpress-plugin/aiwp-elementor-bridge into wp-content/plugins/.",
    "Define AIWP_EB_POC_SECRET in wp-config.php for authenticated REST calls.",
    "Run: wp eval-file wp-content/plugins/aiwp-elementor-bridge/bin/run-poc-harness.php",
    "Complete docs/ELEMENTOR_POC.md manual checklist; update DECISIONS.md with results.",
  ];
  console.log(JSON.stringify(report, null, 2));
  process.exit(0);
}

report.liveValidation = "environment_partial";
report.conclusion =
  "PHP detected. Continue with disposable WP bootstrap and plugin harness; UI checks remain manual.";
console.log(JSON.stringify(report, null, 2));
process.exit(0);
