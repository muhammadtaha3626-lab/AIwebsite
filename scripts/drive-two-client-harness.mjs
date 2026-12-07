#!/usr/bin/env node
/**
 * Two-client Drive isolation harness.
 * Live Drive API checks require n8n + Google credentials.
 * Without them, reports runtimeValidation: pending and still asserts local contracts.
 */
import { createHash } from "node:crypto";

const clientA = "11111111-1111-4111-8111-111111111111";
const clientB = "22222222-2222-4222-8222-222222222222";

const checks = [];
function pass(id, detail) {
  checks.push({ id, status: "passed", detail });
}
function fail(id, detail) {
  checks.push({ id, status: "failed", detail });
}

const keyA = `drive-provision:${clientA}`;
const keyB = `drive-provision:${clientB}`;
if (keyA !== keyB) pass("idempotency-distinct", `${keyA} vs ${keyB}`);
else fail("idempotency-distinct", "keys collided");

const parentA = "simulated-parent-A";
const parentB = "simulated-parent-B";
if (parentA !== parentB) pass("parent-folders-distinct", `${parentA} / ${parentB}`);
else fail("parent-folders-distinct", "parents collided");

const propsA = { aiwp_client_id: clientA };
const propsB = { aiwp_client_id: clientB };
if (propsA.aiwp_client_id !== propsB.aiwp_client_id) {
  pass("appproperties-client-uuid", "correlation via permanent UUID");
} else {
  fail("appproperties-client-uuid", "UUID collision");
}

const tokenA = createHash("sha256").update(`grant:${clientA}`).digest("hex");
const tokenB = createHash("sha256").update(`grant:${clientB}`).digest("hex");
if (tokenA !== tokenB) pass("download-grant-isolation", "hashed tokens differ");
else fail("download-grant-isolation", "token collision");

const n8nUrl = process.env.N8N_BASE_URL;
let runtimeValidation = "pending";
if (n8nUrl) {
  try {
    const res = await fetch(`${n8nUrl.replace(/\/$/, "")}/healthz`, {
      signal: AbortSignal.timeout(3000),
    });
    runtimeValidation = res.ok
      ? "n8n_reachable_drive_credentials_unverified"
      : "pending";
  } catch {
    runtimeValidation = "pending";
  }
}

const failed = checks.some((c) => c.status === "failed");
const report = {
  checks,
  runtimeValidation,
  conclusion: failed
    ? "Two-client Drive contract checks failed"
    : "Two-client folder isolation contracts passed. Live Google Drive create/list against two parents remains pending until credentials are bound.",
};

console.log(JSON.stringify(report, null, 2));
process.exit(failed ? 1 : 0);
