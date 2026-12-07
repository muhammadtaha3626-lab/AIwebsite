/**
 * Hardcode Next.js callback URL into tracked workflow HTTP Request nodes.
 * (URL is not a secret; HMAC stays as paste placeholder in tracked JSON.)
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const workflowsDir = path.join(__dirname, "..", "workflows");

const CALLBACK_URL =
  process.env.AIWP_CALLBACK_URL ||
  "https://hurled-gerbil-promptly.ngrok-free.dev/api/webhooks/n8n/callback";

const FROM = "={{ $env.AIWP_CALLBACK_BASE_URL }}/api/webhooks/n8n/callback";

let changedFiles = 0;
let replacements = 0;

for (const file of fs.readdirSync(workflowsDir).filter((f) => f.endsWith(".json"))) {
  const filePath = path.join(workflowsDir, file);
  let raw = fs.readFileSync(filePath, "utf8");
  const count = raw.split(FROM).length - 1;
  if (count === 0) continue;
  raw = raw.split(FROM).join(CALLBACK_URL);
  fs.writeFileSync(filePath, raw);
  changedFiles += 1;
  replacements += count;
}

console.log(
  JSON.stringify({ callbackUrl: CALLBACK_URL, changedFiles, replacements }, null, 2),
);
