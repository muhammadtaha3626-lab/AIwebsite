/**
 * Fix Sign/Verify HMAC guards so bind-live-secrets can paste the real secret
 * without making `secret === '<real>'` always throw.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const workflowsDir = path.join(__dirname, "..", "workflows");

const FROM_EQ =
  "if (!secret || secret === 'PASTE_SAME_SECRET_AS_N8N_WEBHOOK_HMAC_SECRET')";
const TO_EQ =
  "if (!secret || secret.indexOf('PASTE_SAME_SECRET') === 0)";

let files = 0;
let replacements = 0;

for (const file of fs.readdirSync(workflowsDir).filter((f) => f.endsWith(".json"))) {
  const filePath = path.join(workflowsDir, file);
  let raw = fs.readFileSync(filePath, "utf8");
  const count = raw.split(FROM_EQ).length - 1;
  if (count === 0) continue;
  raw = raw.split(FROM_EQ).join(TO_EQ);
  fs.writeFileSync(filePath, raw);
  files += 1;
  replacements += count;
  console.log(`${file}: ${count}`);
}

console.log(JSON.stringify({ files, replacements }, null, 2));
