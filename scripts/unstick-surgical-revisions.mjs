#!/usr/bin/env node
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const envText = readFileSync(join(root, ".env.local"), "utf8");
const env = Object.fromEntries(
  envText
    .split(/\r?\n/)
    .filter((l) => l && !l.startsWith("#") && l.includes("="))
    .map((l) => {
      const i = l.indexOf("=");
      return [l.slice(0, i).trim(), l.slice(i + 1).trim()];
    }),
);

const url = (env.NEXT_PUBLIC_SUPABASE_URL || env.SUPABASE_URL || "").replace(/\/$/, "");
const key = env.SUPABASE_SERVICE_ROLE_KEY || "";
if (!url || !key) {
  console.error("Missing Supabase env");
  process.exit(1);
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function slugify(label) {
  return (
    label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 48) || "page"
  );
}
function parseRenameIntent(message) {
  const text = message.replace(/\s+/g, " ").trim();
  const patterns = [
    /(?:can\s+you\s+)?(?:please\s+)?(?:change|chnage|rename|replace|update|swap)\s+(?:the\s+)?(?:name\s+)?["']?([^"']+?)["']?\s+(?:in\s+(?:the\s+)?(?:nav(?:bar)?|menu|header)\s+)?(?:to|with|into)\s+["']?([^"'\n.?!,]+)["']?/i,
    /(?:the\s+)?name\s+["']?([^"']+?)["']?\s+to\s+["']?([^"'\n.?!,]+)["']?/i,
  ];
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (!match?.[1] || !match?.[2]) continue;
    const from = match[1]
      .replace(/\s+in\s+(?:the\s+)?(?:nav(?:bar)?|menu|header)\s*$/i, "")
      .replace(/\?+$/, "")
      .trim();
    const to = match[2]
      .replace(/\s+in\s+(?:the\s+)?(?:nav(?:bar)?|menu|header)\s*$/i, "")
      .replace(/\?+$/, "")
      .trim();
    if (from && to && from.toLowerCase() !== to.toLowerCase()) return { from, to };
  }
  return null;
}
function parseAddNavIntent(message) {
  const text = message.replace(/\s+/g, " ").trim();
  const patterns = [
    /(?:can\s+you\s+)?(?:please\s+)?(?:add|insert|include|put)\s+(?:(?:one|onr|another|a|an|one\s+more|onr\s+more)\s+)?(?:more\s+)?(?:nav(?:bar)?|menu)\s+(?:name|item|link|label|tab)?\s*["']?([^"'\n.?!,]+)["']?/i,
    /(?:can\s+you\s+)?(?:please\s+)?(?:add|insert|include)\s+["']?([^"'\n.?!,]+?)["']?\s+(?:to|in|into)\s+(?:the\s+)?(?:nav(?:bar)?|menu|header)/i,
  ];
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (!match?.[1]) continue;
    let label = match[1]
      .replace(/\s+in\s+(?:the\s+)?(?:nav(?:bar)?|menu|header)\s*$/i, "")
      .replace(/\?+$/, "")
      .replace(/^(?:name|item|link|label|called|named)\s+/i, "")
      .replace(/^(?:more\s+)?(?:name|item|link|label)\s+/i, "")
      .trim();
    if (label.length >= 1 && label.length <= 40) return { label };
  }
  return null;
}
function variantsFor(label) {
  const raw = label.trim();
  const title = raw.replace(/\w\S*/g, (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
  return [...new Set([raw, raw.toLowerCase(), raw.toUpperCase(), title, raw.replace(/s$/i, ""), `${raw.replace(/s$/i, "")}s`])].filter(
    (v) => v.length >= 2,
  );
}
function replaceTextNodeLabel(html, from, to) {
  let next = html.replace(new RegExp(`([>\\s]*)(${escapeRegExp(from)})([\\s]*<)`, "gi"), `$1${to}$3`);
  for (const attr of ["aria-label", "title", "data-label"]) {
    next = next.replace(new RegExp(`(${attr}\\s*=\\s*["'])(${escapeRegExp(from)})(["'])`, "gi"), `$1${to}$3`);
  }
  return next;
}
function applySurgical(html, message) {
  const rename = parseRenameIntent(message);
  if (rename) {
    let updated = html;
    let count = 0;
    for (const variant of variantsFor(rename.from)) {
      const before = updated;
      updated = replaceTextNodeLabel(updated, variant, rename.to);
      if (updated !== before) count += 1;
    }
    if (!count) return { applied: false, html, summary: `Could not find “${rename.from}”.` };
    return {
      applied: true,
      html: updated,
      summary: `Renamed “${rename.from}” to “${rename.to}” in the navigation.`,
    };
  }
  const add = parseAddNavIntent(message);
  if (!add) return { applied: false, html, summary: "Not surgical." };
  const scope = html.match(/<nav\b[\s\S]*?<\/nav>/i) || html.match(/<header\b[\s\S]*?<\/header>/i);
  if (!scope) return { applied: false, html, summary: "No nav found." };
  const block = scope[0];
  if (new RegExp(`>[\\s]*${escapeRegExp(add.label)}[\\s]*<`, "i").test(block)) {
    return { applied: true, html, summary: `“${add.label}” already in navigation.` };
  }
  const anchors = [...block.matchAll(/<a\b[^>]*>[\s\S]*?<\/a>/gi)];
  const last = anchors[anchors.length - 1];
  if (!last) return { applied: false, html, summary: "No nav links." };
  let insertion = last[0];
  const href = `#${slugify(add.label)}`;
  insertion = insertion.replace(/\bhref\s*=\s*["'][^"']*["']/i, `href="${href}"`);
  insertion = insertion.replace(/(<a\b[^>]*>)([\s\S]*?)(<\/a>)/i, `$1${add.label}$3`);
  const at = last.index + last[0].length;
  const nextBlock = `${block.slice(0, at)}${insertion}${block.slice(at)}`;
  return {
    applied: true,
    html: html.replace(block, nextBlock),
    summary: `Added “${add.label}” to the navigation.`,
  };
}

async function sb(path, { method = "GET", body } = {}) {
  const res = await fetch(`${url}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      Prefer: "return=representation",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status}: ${text.slice(0, 400)}`);
  return json;
}

function phase1(row) {
  const spec = row?.design_spec && typeof row.design_spec === "object" ? row.design_spec : {};
  return spec.phase1 && typeof spec.phase1 === "object" ? spec.phase1 : {};
}

const rows = await sb(
  "design_concepts?status=in.(generating,queued,rendering)&select=id,status,summary,prototype_html,design_spec,parent_concept_id,provider,content_hash,desktop_preview_data_url,mobile_preview_data_url,render_mode,client_id,updated_at&order=updated_at.desc&limit=30",
);
const list = Array.isArray(rows) ? rows : [];
const fixed = [];

for (const row of list) {
  const p1 = phase1(row);
  const feedback = String(p1.rejection_feedback || "").trim();
  let html = String(row.prototype_html || "").trim();
  if (!html && row.parent_concept_id) {
    const parents = await sb(
      `design_concepts?id=eq.${row.parent_concept_id}&select=prototype_html,desktop_preview_data_url,mobile_preview_data_url,render_mode&limit=1`,
    );
    const parent = Array.isArray(parents) ? parents[0] : null;
    html = String(parent?.prototype_html || "").trim();
    if (parent && !row.desktop_preview_data_url) {
      row.desktop_preview_data_url = parent.desktop_preview_data_url;
      row.mobile_preview_data_url = parent.mobile_preview_data_url;
      row.render_mode = parent.render_mode;
    }
  }
  if (!html || !feedback) {
    console.log(JSON.stringify({ skipped: row.id, reason: "missing_html_or_feedback" }));
    continue;
  }
  const surgical = applySurgical(html, feedback);
  if (!surgical.applied) {
    console.log(JSON.stringify({ skipped: row.id, feedback, reason: surgical.summary }));
    continue;
  }
  const readyAt = new Date().toISOString();
  const nextHash = createHash("sha256")
    .update([row.id, surgical.html, feedback, readyAt].join("|"))
    .digest("hex");
  await sb(`design_concepts?id=eq.${row.id}`, {
    method: "PATCH",
    body: {
      status: "ready",
      summary: surgical.summary,
      prototype_html: surgical.html,
      desktop_preview_data_url: row.desktop_preview_data_url,
      mobile_preview_data_url: row.mobile_preview_data_url,
      render_mode: row.render_mode || "live",
      live_ai: true,
      content_hash: nextHash,
      error_message: null,
      updated_at: readyAt,
      design_spec: {
        ...(row.design_spec && typeof row.design_spec === "object" ? row.design_spec : {}),
        phase1: {
          ...p1,
          approval_status: "pending",
          regenerate_requested: false,
          cursor_revision_pending: false,
          surgical_local: true,
          surgical_summary: surgical.summary,
          unstuck_at: readyAt,
        },
      },
    },
  });
  if (row.parent_concept_id && row.client_id) {
    try {
      await sb("design_concept_messages", {
        method: "POST",
        body: {
          concept_id: row.parent_concept_id,
          client_id: row.client_id,
          role: "assistant",
          body: `${surgical.summary} Please review the updated preview.`,
          revision_concept_id: row.id,
          created_by: null,
        },
      });
    } catch {
      /* ignore */
    }
  }
  fixed.push({ id: row.id, summary: surgical.summary, feedback });
}

console.log(JSON.stringify({ scanned: list.length, fixed: fixed.length, items: fixed }, null, 2));
