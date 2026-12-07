/**
 * Easy host-compat fixes for AIWP n8n workflows:
 * - Replace Sign Callback $env/WebCrypto with paste-HMAC (from 00-error-handler)
 * - Replace Verify Inbound HMAC $env/WebCrypto with paste-HMAC verify
 * - Replace $env feature flags with local Code constants
 *
 * Does NOT embed real secrets.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const workflowsDir = path.join(__dirname, "..", "workflows");

const err = JSON.parse(
  fs.readFileSync(path.join(workflowsDir, "00-error-handler.json"), "utf8"),
);
const signTemplate = err.nodes.find((n) => n.name === "Sign Callback");
if (!signTemplate) throw new Error("00 Sign Callback missing");
const PASTE_SIGN_CODE = signTemplate.parameters.jsCode;

/** Pure-JS HMAC helpers shared with sign template (duplicated for inbound verify). */
const HMAC_HELPERS = `function utf8Bytes(str) {
  const bytes = [];
  for (let i = 0; i < str.length; i++) {
    let c = str.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
      const next = str.charCodeAt(++i);
      c = 0x10000 + ((c & 0x3ff) << 10) + (next & 0x3ff);
    }
    if (c < 0x80) bytes.push(c);
    else if (c < 0x800) bytes.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
    else if (c < 0x10000) {
      bytes.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
    } else {
      bytes.push(
        0xf0 | (c >> 18),
        0x80 | ((c >> 12) & 0x3f),
        0x80 | ((c >> 6) & 0x3f),
        0x80 | (c & 0x3f),
      );
    }
  }
  return Uint8Array.from(bytes);
}

function rotr(x, n) {
  return (x >>> n) | (x << (32 - n));
}

function sha256(data) {
  const K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ];
  const bitLen = data.length * 8;
  const withPad = new Uint8Array(((data.length + 9 + 63) >> 6) << 6);
  withPad.set(data);
  withPad[data.length] = 0x80;
  const view = new DataView(withPad.buffer);
  view.setUint32(withPad.length - 8, Math.floor(bitLen / 0x100000000));
  view.setUint32(withPad.length - 4, bitLen >>> 0);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;
  const w = new Uint32Array(64);

  for (let i = 0; i < withPad.length; i += 64) {
    for (let t = 0; t < 16; t++) w[t] = view.getUint32(i + t * 4);
    for (let t = 16; t < 64; t++) {
      const s0 = rotr(w[t - 15], 7) ^ rotr(w[t - 15], 18) ^ (w[t - 15] >>> 3);
      const s1 = rotr(w[t - 2], 17) ^ rotr(w[t - 2], 19) ^ (w[t - 2] >>> 10);
      w[t] = (w[t - 16] + s0 + w[t - 7] + s1) >>> 0;
    }
    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;
    for (let t = 0; t < 64; t++) {
      const s1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + s1 + ch + K[t] + w[t]) >>> 0;
      const s0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (s0 + maj) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }
    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  const out = new Uint8Array(32);
  const outView = new DataView(out.buffer);
  outView.setUint32(0, h0);
  outView.setUint32(4, h1);
  outView.setUint32(8, h2);
  outView.setUint32(12, h3);
  outView.setUint32(16, h4);
  outView.setUint32(20, h5);
  outView.setUint32(24, h6);
  outView.setUint32(28, h7);
  return out;
}

function hmacSha256Hex(secret, message) {
  let key = utf8Bytes(secret);
  if (key.length > 64) key = sha256(key);
  const block = new Uint8Array(64);
  block.set(key);
  const oPad = new Uint8Array(64);
  const iPad = new Uint8Array(64);
  for (let i = 0; i < 64; i++) {
    oPad[i] = block[i] ^ 0x5c;
    iPad[i] = block[i] ^ 0x36;
  }
  const msg = utf8Bytes(message);
  const inner = new Uint8Array(64 + msg.length);
  inner.set(iPad);
  inner.set(msg, 64);
  const innerHash = sha256(inner);
  const outer = new Uint8Array(96);
  outer.set(oPad);
  outer.set(innerHash, 64);
  const mac = sha256(outer);
  let hex = '';
  for (let i = 0; i < mac.length; i++) hex += mac[i].toString(16).padStart(2, '0');
  return hex;
}
`;

const PASTE_VERIFY_CODE = `${HMAC_HELPERS}
const root = $input.first().json;
const headers = root.headers || {};
const lower = {};
for (const [k, v] of Object.entries(headers)) lower[String(k).toLowerCase()] = v;
const signature = lower['x-aiwp-signature'];
const timestamp = lower['x-aiwp-timestamp'];

// Do not read $env — this host blocks it. Paste same secret as Next.js N8N_WEBHOOK_HMAC_SECRET.
const secret = 'PASTE_SAME_SECRET_AS_N8N_WEBHOOK_HMAC_SECRET';
if (!secret || secret === 'PASTE_SAME_SECRET_AS_N8N_WEBHOOK_HMAC_SECRET') {
  throw new Error('HMAC secret missing. Paste N8N_WEBHOOK_HMAC_SECRET into this Code node.');
}
if (!signature || !timestamp) throw new Error('Missing inbound HMAC headers (x-aiwp-signature / x-aiwp-timestamp)');
const skewMs = 5 * 60 * 1000;
const ts = Date.parse(timestamp);
if (Number.isNaN(ts) || Math.abs(Date.now() - ts) > skewMs) throw new Error('Inbound timestamp outside skew window');
const bodyObj = root.body !== undefined ? root.body : root;
const rawBody = typeof bodyObj === 'string' ? bodyObj : JSON.stringify(bodyObj);
const expected = hmacSha256Hex(secret, \`\${timestamp}.\${rawBody}\`);
if (expected.length !== String(signature).length) throw new Error('Invalid inbound HMAC signature');
let ok = true;
for (let i = 0; i < expected.length; i++) {
  if (expected.charCodeAt(i) !== String(signature).charCodeAt(i)) ok = false;
}
if (!ok) throw new Error('Invalid inbound HMAC signature');
return [{ json: root }];
`;

const SIGN_NOTES =
  "HMAC-SHA256 hex over `${timestamp}.${rawBody}` in plain JavaScript. Paste N8N_WEBHOOK_HMAC_SECRET into the secret constant in this node. This sandbox has no Web Crypto and blocks $env.";

const report = {
  signPatched: [],
  verifyPatched: [],
  flagPatched: [],
  skippedAlreadyPaste: [],
  unchanged: [],
};

function needsEnvCryptoFix(code) {
  return (
    code.includes("$env.AIWP_HMAC_SECRET") ||
    code.includes("crypto.subtle")
  );
}

function patchFlags(code) {
  let next = code;
  let changed = false;

  if (next.includes("$env.AIWP_BACKUP_LIVE")) {
    next = next.replace(
      /const live = String\(\$env\.AIWP_BACKUP_LIVE \|\| ''\)\.toLowerCase\(\) === 'true';/,
      [
        "// Do not read $env — this host blocks env access in Code nodes.",
        "// Set to 'true' in n8n UI only after real backup/recovery steps are wired.",
        "const AIWP_BACKUP_LIVE = 'false';",
        "const live = AIWP_BACKUP_LIVE.toLowerCase() === 'true';",
      ].join("\n"),
    );
    changed = true;
  }

  if (next.includes("$env.AIWP_GOOGLE_DRIVE_CREDENTIALS_BOUND")) {
    next = next.replace(
      /const credentialsBound = Boolean\(\$env\.AIWP_GOOGLE_DRIVE_CREDENTIALS_BOUND\);/,
      [
        "// Do not read $env — this host blocks env access in Code nodes.",
        "// Set to 'true' in n8n UI only after Google Drive credentials are live-verified.",
        "const AIWP_GOOGLE_DRIVE_CREDENTIALS_BOUND = 'false';",
        "const credentialsBound = AIWP_GOOGLE_DRIVE_CREDENTIALS_BOUND === 'true';",
      ].join("\n"),
    );
    changed = true;
  }

  // Soften crypto.randomUUID when sandbox may lack Web Crypto
  if (next.includes("crypto.randomUUID()")) {
    if (!next.includes("function newUuid(")) {
      next =
        [
          "function newUuid() {",
          "  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {",
          "    return crypto.randomUUID();",
          "  }",
          "  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {",
          "    const r = (Math.random() * 16) | 0;",
          "    const v = c === 'x' ? r : (r & 0x3) | 0x8;",
          "    return v.toString(16);",
          "  });",
          "}",
          "",
        ].join("\n") + next.replaceAll("crypto.randomUUID()", "newUuid()");
      changed = true;
    } else {
      const replaced = next.replaceAll("crypto.randomUUID()", "newUuid()");
      if (replaced !== next) {
        next = replaced;
        changed = true;
      }
    }
  }

  return { code: next, changed };
}

const files = fs
  .readdirSync(workflowsDir)
  .filter((f) => f.endsWith(".json"))
  .sort();

for (const file of files) {
  if (file === "00-error-handler.json") continue;

  const filePath = path.join(workflowsDir, file);
  const wf = JSON.parse(fs.readFileSync(filePath, "utf8"));
  let fileChanged = false;
  const fileActions = [];

  for (const node of wf.nodes || []) {
    if (node.type !== "n8n-nodes-base.code") continue;
    const code = String(node.parameters?.jsCode || "");
    const name = String(node.name || "");

    if (
      (name === "Sign Callback" || name === "Sign Callback Next.js") &&
      needsEnvCryptoFix(code)
    ) {
      node.parameters.jsCode = PASTE_SIGN_CODE;
      node.notes = SIGN_NOTES;
      node.notesInFlow = true;
      fileChanged = true;
      fileActions.push("sign");
      continue;
    }

    if (
      (name === "Sign Callback" || name === "Sign Callback Next.js") &&
      code.includes("PASTE_SAME_SECRET_AS_N8N_WEBHOOK_HMAC_SECRET")
    ) {
      report.skippedAlreadyPaste.push(`${file}:${name}`);
    }

    if (name === "Verify Inbound HMAC" && needsEnvCryptoFix(code)) {
      node.parameters.jsCode = PASTE_VERIFY_CODE;
      node.notes =
        "Inbound HMAC verify via plain JS. Paste N8N_WEBHOOK_HMAC_SECRET. Host blocks $env / Web Crypto.";
      node.notesInFlow = true;
      fileChanged = true;
      fileActions.push("verify");
      continue;
    }

    const flagged = patchFlags(code);
    if (flagged.changed) {
      node.parameters.jsCode = flagged.code;
      fileChanged = true;
      fileActions.push("flags");
    }
  }

  if (fileChanged) {
    fs.writeFileSync(filePath, `${JSON.stringify(wf, null, 2)}\n`);
    if (fileActions.includes("sign")) report.signPatched.push(file);
    if (fileActions.includes("verify")) report.verifyPatched.push(file);
    if (fileActions.includes("flags")) report.flagPatched.push(file);
  } else {
    report.unchanged.push(file);
  }
}

const out = path.join(__dirname, "patch-easy-host-compat-report.json");
fs.writeFileSync(out, JSON.stringify(report, null, 2));
console.log(
  JSON.stringify(
    {
      signPatched: report.signPatched.length,
      verifyPatched: report.verifyPatched.length,
      flagPatched: report.flagPatched.length,
      skippedAlreadyPaste: report.skippedAlreadyPaste.length,
      unchanged: report.unchanged.length,
      out,
    },
    null,
    2,
  ),
);
