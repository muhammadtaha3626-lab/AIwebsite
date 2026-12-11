/**
 * Fast, deterministic surgical HTML edits for Design Review chat.
 * Handles common rename/replace requests without a full n8n redesign.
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
    // Drop trailing "in navbar/menu" leftovers on the from side.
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
    // singular/plural-ish helpers for nav words like Listing(s)
    raw.replace(/s$/i, ""),
    `${raw.replace(/s$/i, "")}s`,
  ]);
  return [...set].filter((v) => v.length >= 2);
}

function replaceTextNodeLabel(html: string, from: string, to: string): string {
  // Prefer visible text between tags: >Listings</a>
  const betweenTags = new RegExp(
    `(>[\\s]*)(${escapeRegExp(from)})([\\s]*<)`,
    "gi",
  );
  let next = html.replace(betweenTags, `$1${to}$3`);

  // Also handle aria-label / title attributes that mirror the nav label.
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
        // Keep destination casing: if variant was Title Case and `to` is lowercase, use as requested.
        nextBlock = replaceTextNodeLabel(nextBlock, variant, to);
        if (nextBlock !== before) count += 1;
      }
      return nextBlock;
    });
  }

  // Fallback: whole-document visible text replace if nav scopes missed.
  if (count === 0) {
    for (const variant of variantsFor(from)) {
      const before = updated;
      updated = replaceTextNodeLabel(updated, variant, to);
      if (updated !== before) count += 1;
    }
  }

  return { html: updated, count };
}

/**
 * Apply a surgical revision when the feedback is a clear rename/replace.
 * Returns applied:false for complex requests that still need the AI pipeline.
 */
export function applySurgicalHtmlRevision(
  html: string,
  message: string,
): SurgicalHtmlResult {
  const source = String(html || "");
  if (!source.trim()) {
    return { html: source, applied: false, summary: "No HTML to revise." };
  }

  const intent = parseRenameIntent(message);
  if (!intent) {
    return {
      html: source,
      applied: false,
      summary: "Feedback needs a full AI revision.",
    };
  }

  const { html: next, count } = replaceInNavScopes(
    source,
    intent.from,
    intent.to,
  );

  if (count === 0 || next === source) {
    // Try exact from string once more without variants.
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
