import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "workflows-bound");
const PLACEHOLDER = "PASTE_SAME_SECRET_AS_N8N_WEBHOOK_HMAC_SECRET";
const CB = "hurled-gerbil-promptly.ngrok-free.dev/api/webhooks/n8n/callback";

const must = [];
const optional = [];

for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".json")).sort()) {
  const t = fs.readFileSync(path.join(dir, f), "utf8");
  const hasSign = t.includes("Sign Callback") || t.includes("Verify Inbound HMAC");
  const hasCb = t.includes(CB);
  const stillPlaceholder = t.includes(PLACEHOLDER);
  const secretBound = hasSign && !stillPlaceholder;
  const row = { f, hasSign, hasCb, secretBound, stillPlaceholder };
  if (hasSign || hasCb) must.push(row);
  else optional.push(row);
}

console.log("=== REPLACE / IMPORT (required) ===");
for (const r of must) {
  console.log(
    `${r.f}  secret=${r.secretBound ? "yes" : r.hasSign ? "NO" : "n/a"}  callback=${r.hasCb ? "yes" : "no"}`,
  );
}
console.log(`\nTotal required: ${must.length}`);
console.log("\n=== OPTIONAL (no Sign/Verify/callback change) ===");
for (const r of optional) console.log(r.f);
console.log(`\nTotal optional: ${optional.length}`);
