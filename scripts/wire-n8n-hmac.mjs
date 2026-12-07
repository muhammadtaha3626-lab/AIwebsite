import fs from "node:fs";
import path from "node:path";

const dir = "n8n/workflows";

/** Plain HMAC-SHA256. This n8n host blocks $env and has no Web Crypto in Code nodes. */
const signJs = fs.readFileSync(
  path.join("n8n/docs/SIGN_CALLBACK_CODE.js"),
  "utf8",
);

const files = fs.readdirSync(dir).filter((f) => f.endsWith(".json"));
const updated = [];

for (const file of files) {
  const full = path.join(dir, file);
  const wf = JSON.parse(fs.readFileSync(full, "utf8"));
  let changed = false;

  for (const node of wf.nodes || []) {
    if (
      node.type === "n8n-nodes-base.code" &&
      typeof node.parameters?.jsCode === "string" &&
      (node.parameters.jsCode.includes("AIWP_HMAC_SECRET") ||
        node.name?.startsWith("Sign"))
    ) {
      node.parameters.jsCode = signJs;
      node.notes =
        "HMAC-SHA256 hex over `${timestamp}.${rawBody}` in plain JavaScript. Paste N8N_WEBHOOK_HMAC_SECRET into the secret constant. This sandbox has no Web Crypto and blocks $env.";
      changed = true;
    }

    if (
      node.type === "n8n-nodes-base.httpRequest" &&
      JSON.stringify(node.parameters || {}).includes(
        "AIWP_HMAC_SIGNATURE_PLACEHOLDER",
      )
    ) {
      // legacy path — should already be patched
      const headers = node.parameters.headerParameters?.parameters || [];
      for (const h of headers) {
        if (h.name === "x-aiwp-signature") {
          h.value = "={{ $json.signature }}";
        }
      }
      delete node.parameters.jsonBody;
      node.parameters.specifyBody = "raw";
      node.parameters.rawContentType = "application/json";
      node.parameters.body = "={{ $json.rawBody }}";
      changed = true;
    }
  }

  // Ensure Sign nodes exist for any HTTP callback still missing them
  const httpNodes = (wf.nodes || []).filter(
    (n) =>
      n.type === "n8n-nodes-base.httpRequest" &&
      (n.parameters?.body === "={{ $json.rawBody }}" ||
        JSON.stringify(n.parameters || {}).includes("/api/webhooks/n8n/callback")),
  );

  for (const http of httpNodes) {
    const usesSignature = (http.parameters.headerParameters?.parameters || []).some(
      (h) => h.name === "x-aiwp-signature",
    );
    if (!usesSignature) continue;

    const signName =
      http.name === "Notify Next.js Callback"
        ? "Sign Callback"
        : `Sign ${http.name}`;

    const existing = (wf.nodes || []).find((n) => n.name === signName);
    if (existing) {
      existing.parameters.jsCode = signJs;
      changed = true;
      continue;
    }

    const signNode = {
      id: `${http.id}-sign`,
      name: signName,
      type: "n8n-nodes-base.code",
      typeVersion: 2,
      position: [http.position[0] - 220, http.position[1]],
      parameters: { jsCode: signJs },
      notesInFlow: true,
      notes:
        "HMAC-SHA256 hex over `${timestamp}.${rawBody}` in plain JavaScript. Paste N8N_WEBHOOK_HMAC_SECRET into the secret constant.",
    };
    http.position[0] = http.position[0] + 40;
    wf.nodes.push(signNode);

    for (const ports of Object.values(wf.connections || {})) {
      for (const main of ports.main || []) {
        for (const link of main || []) {
          if (link.node === http.name) {
            link.node = signName;
          }
        }
      }
    }
    wf.connections[signName] = {
      main: [[{ node: http.name, type: "main", index: 0 }]],
    };
    changed = true;
  }

  if (changed) {
    fs.writeFileSync(full, `${JSON.stringify(wf, null, 2)}\n`);
    updated.push(file);
  }
}

console.log(`Updated ${updated.length} workflows:`);
for (const f of updated) console.log(` - ${f}`);
