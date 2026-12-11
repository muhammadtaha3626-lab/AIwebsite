/**
 * Fast, deterministic surgical HTML edits for Design Review chat.
 * Handles common rename/replace and add-nav-item requests instantly.
 */

export type SurgicalHtmlResult = {
  html: string;
  applied: boolean;
  summary: string;
  from?: string;
  to?: string;
};

function unescapeLoose(value: string): string {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function slugify(label: string): string {
  return label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48) || "page";
}

/** Pull "change X to Y" style pairs from free-form feedback. */
export function parseRenameIntent(
  message: string,
): { from: string; to: string } | null {
  const text = message.replace(/\s+/g, " ").trim();
  if (!text) return null;

  const patterns: RegExp[] = [
    // "change/chnage the name listing to testing in navbar"
    /(?:can\s+you\s+)?(?:please\s+)?(?:change|chnage|rename|replace|update|swap)\s+(?:the\s+)?(?:name\s+)?["'“”]?([^"'“”]+?)["'“”]?\s+(?:in\s+(?:the\s+)?(?:nav(?:bar)?|menu|header)\s+)?(?:to|with|into)\s+["'“”]?([^"'“”\n.?!,]+)["'“”]?/i,
    /(?:the\s+)?name\s+["'“”]?([^"'“”]+?)["'“”]?\s+to\s+["'“”]?([^"'“”\n.?!,]+)["'“”]?/i,
    /(?:change|chnage|rename|replace|update)\s+(?:the\s+)?(?:nav(?:bar)?|menu|header)\s+(?:label|item|link|name)?\s*["'“”]?([^"'“”]+?)["'“”]?\s+(?:to|with)\s+["'“”]?([^"'“”\n.?!,]+)["'“”]?/i,
    /["'“”]([^"'“”]{1,40})["'“”]\s*(?:→|->|to|with)\s*["'“”]([^"'“”]{1,40})["'“”]/i,
  ];

  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (!match?.[1] || !match?.[2]) continue;
    let from = unescapeLoose(match[1]);
    let to = unescapeLoose(match[2]);
    from = from
      .replace(/\s+in\s+(?:the\s+)?(?:nav(?:bar)?|menu|header)\s*$/i, "")
      .replace(/\?+$/, "")
      .trim();
    to = to
      .replace(/\s+in\s+(?:the\s+)?(?:nav(?:bar)?|menu|header)\s*$/i, "")
      .replace(/\?+$/, "")
      .trim();
    if (from && to && from.toLowerCase() !== to.toLowerCase()) {
      return { from, to };
    }
  }
  return null;
}

/** Pull "add navbar item X" style labels from free-form feedback. */
export function parseAddNavIntent(message: string): { label: string } | null {
  const text = message.replace(/\s+/g, " ").trim();
  if (!text) return null;

  const patterns: RegExp[] = [
    // "can you add onr more navbar name tahatest"
    /(?:can\s+you\s+)?(?:please\s+)?(?:add|insert|include|put)\s+(?:(?:one|onr|another|a|an|one\s+more|onr\s+more)\s+)?(?:more\s+)?(?:nav(?:bar)?|menu)\s+(?:name|item|link|label|tab)?\s*["'“”]?([^"'“”\n.?!,]+)["'“”]?/i,
    /(?:can\s+you\s+)?(?:please\s+)?(?:add|insert|include)\s+["'“”]?([^"'“”\n.?!,]+?)["'“”]?\s+(?:to|in|into)\s+(?:the\s+)?(?:nav(?:bar)?|menu|header)/i,
    /(?:can\s+you\s+)?(?:please\s+)?(?:add|insert|include)\s+(?:a\s+|an\s+|another\s+)?(?:nav(?:bar)?|menu)\s+(?:link|item|name|label)\s*(?:called|named|:)?\s*["'“”]?([^"'“”\n.?!,]+)["'“”]?/i,
  ];

  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (!match?.[1]) continue;
    let label = unescapeLoose(match[1])
      .replace(/\s+in\s+(?:the\s+)?(?:nav(?:bar)?|menu|header)\s*$/i, "")
      .replace(/\?+$/, "")
      .replace(/^(?:name|item|link|label|called|named)\s+/i, "")
      .trim();
    // Drop filler words left by "add more navbar name X"
    label = label.replace(/^(?:more\s+)?(?:name|item|link|label)\s+/i, "").trim();
    if (label.length >= 1 && label.length <= 40) {
      return { label };
    }
  }
  return null;
}

function titleCase(value: string): string {
  return value.replace(/\w\S*/g, (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
}

function variantsFor(label: string): string[] {
  const raw = label.trim();
  if (!raw) return [];
  const set = new Set<string>([
    raw,
    raw.toLowerCase(),
    raw.toUpperCase(),
    titleCase(raw),
    raw.replace(/s$/i, ""),
    `${raw.replace(/s$/i, "")}s`,
  ]);
  return [...set].filter((v) => v.length >= 2);
}

function replaceTextNodeLabel(html: string, from: string, to: string): string {
  const betweenTags = new RegExp(
    `(>[\\s]*)(${escapeRegExp(from)})([\\s]*<)`,
    "gi",
  );
  let next = html.replace(betweenTags, `$1${to}$3`);

  for (const attr of ["aria-label", "title", "data-label"]) {
    const attrRe = new RegExp(
      `(${attr}\\s*=\\s*["'])(${escapeRegExp(from)})(["'])`,
      "gi",
    );
    next = next.replace(attrRe, `$1${to}$3`);
  }
  return next;
}

function replaceInNavScopes(html: string, from: string, to: string): {
  html: string;
  count: number;
} {
  const scopePatterns = [
    /<nav\b[\s\S]*?<\/nav>/gi,
    /<header\b[\s\S]*?<\/header>/gi,
    /role\s*=\s*["']navigation["'][\s\S]*?<\/(?:div|ul|nav)>/gi,
  ];

  let updated = html;
  let count = 0;

  for (const scopeRe of scopePatterns) {
    updated = updated.replace(scopeRe, (block) => {
      let nextBlock = block;
      for (const variant of variantsFor(from)) {
        const before = nextBlock;
        nextBlock = replaceTextNodeLabel(nextBlock, variant, to);
        if (nextBlock !== before) count += 1;
      }
      return nextBlock;
    });
  }

  if (count === 0) {
    for (const variant of variantsFor(from)) {
      const before = updated;
      updated = replaceTextNodeLabel(updated, variant, to);
      if (updated !== before) count += 1;
    }
  }

  return { html: updated, count };
}

function findLastAnchorInBlock(block: string): RegExpMatchArray | null {
  const anchors = [...block.matchAll(/<a\b[^>]*>[\s\S]*?<\/a>/gi)];
  return anchors.length ? anchors[anchors.length - 1] : null;
}

function buildNavAnchor(template: string | null, label: string): string {
  const href = `#${slugify(label)}`;
  if (!template) {
    return `<a href="${href}">${label}</a>`;
  }
  let next = template;
  next = next.replace(/\bhref\s*=\s*["'][^"']*["']/i, `href="${href}"`);
  if (!/\bhref\s*=/i.test(next)) {
    next = next.replace(/<a\b/i, `<a href="${href}"`);
  }
  next = next.replace(/(<a\b[^>]*>)([\s\S]*?)(<\/a>)/i, `$1${label}$3`);
  return next;
}

function insertNavItem(html: string, label: string): {
  html: string;
  applied: boolean;
} {
  const scopePatterns = [
    /<nav\b[\s\S]*?<\/nav>/i,
    /<header\b[\s\S]*?<\/header>/i,
    /(?:<[^>]*role\s*=\s*["']navigation["'][^>]*>)[\s\S]*?<\/(?:div|ul|nav)>/i,
  ];

  for (const scopeRe of scopePatterns) {
    const match = html.match(scopeRe);
    if (!match?.[0]) continue;
    const block = match[0];
    if (new RegExp(`>[\\s]*${escapeRegExp(label)}[\\s]*<`, "i").test(block)) {
      return { html, applied: true }; // already present
    }
    const lastAnchor = findLastAnchorInBlock(block);
    if (!lastAnchor || lastAnchor.index == null) continue;
    const insertion = buildNavAnchor(lastAnchor[0], label);
    const at = lastAnchor.index + lastAnchor[0].length;
    const nextBlock = `${block.slice(0, at)}${insertion}${block.slice(at)}`;
    return {
      html: html.replace(block, nextBlock),
      applied: true,
    };
  }

  return { html, applied: false };
}

function applyRename(source: string, intent: { from: string; to: string }): SurgicalHtmlResult {
  const { html: next, count } = replaceInNavScopes(source, intent.from, intent.to);

  if (count === 0 || next === source) {
    const direct = replaceTextNodeLabel(source, intent.from, intent.to);
    if (direct === source) {
      return {
        html: source,
        applied: false,
        summary: `Could not find “${intent.from}” in the design HTML.`,
        from: intent.from,
        to: intent.to,
      };
    }
    return {
      html: direct,
      applied: true,
      summary: `Renamed “${intent.from}” to “${intent.to}”.`,
      from: intent.from,
      to: intent.to,
    };
  }

  return {
    html: next,
    applied: true,
    summary: `Renamed “${intent.from}” to “${intent.to}” in the navigation.`,
    from: intent.from,
    to: intent.to,
  };
}

/**
 * Apply a surgical revision when the feedback is a clear rename or add-nav request.
 * Returns applied:false for complex requests that still need the Cursor agent.
 */
export function applySurgicalHtmlRevision(
  html: string,
  message: string,
): SurgicalHtmlResult {
  const source = String(html || "");
  if (!source.trim()) {
    return { html: source, applied: false, summary: "No HTML to revise." };
  }

  const rename = parseRenameIntent(message);
  if (rename) {
    return applyRename(source, rename);
  }

  const addNav = parseAddNavIntent(message);
  if (addNav) {
    const result = insertNavItem(source, addNav.label);
    if (!result.applied) {
      return {
        html: source,
        applied: false,
        summary: `Could not find a navigation menu to add “${addNav.label}”.`,
        to: addNav.label,
      };
    }
    return {
      html: result.html,
      applied: true,
      summary: `Added “${addNav.label}” to the navigation.`,
      to: addNav.label,
    };
  }

  return {
    html: source,
    applied: false,
    summary: "Feedback needs a Cursor design agent revision.",
  };
}
