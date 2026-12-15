import { isSafeAssetUrl, looksLikeImageUrl } from "./assetUrl";
import { sanitizeCss, sanitizeHtml } from "./sanitize";
import type { ExportPage } from "./types";

const MAX_PAGES = 12;
const MAX_HTML = 1_500_000;
const MAX_ASSETS = 40;

type Piece = { name: string; html: string; css: string };

function phase1(spec: unknown): Record<string, unknown> {
  if (!spec || typeof spec !== "object") return {};
  const phase = (spec as { phase1?: unknown }).phase1;
  if (!phase || typeof phase !== "object") return {};
  return phase as Record<string, unknown>;
}

function sharedCss(phase: Record<string, unknown>): string {
  const pack = phase.wordpress_package;
  const fromPack =
    pack && typeof pack === "object" && typeof (pack as { css?: unknown }).css === "string"
      ? (pack as { css: string }).css
      : "";
  const prod = typeof phase.production_css === "string" ? phase.production_css : "";
  if (fromPack && prod && fromPack !== prod) return `${fromPack}\n${prod}`;
  return fromPack || prod || "";
}

function needsSharedCss(html: string): boolean {
  return !/<style[\s>]/i.test(html) && !/rel\s*=\s*["']stylesheet["']/i.test(html);
}

function fingerprint(html: string): string {
  return `${html.length}:${html.replace(/\s+/g, " ").trim().slice(0, 2000)}`;
}

function humanize(value: string): string {
  const clean = value.replace(/\.[a-z0-9]+$/i, "").replace(/[_-]+/g, " ").trim();
  if (!clean) return "Page";
  return clean.replace(/\b\w/g, (char) => char.toUpperCase());
}

function nameFromFile(fileName: string): string {
  const base = fileName.replace(/^.*[/\\]/, "").replace(/\.html?$/i, "");
  if (/^(index|home)$/i.test(base)) return "Home";
  return humanize(base).slice(0, 80);
}

function titleFromHtml(html: string): string | null {
  const match = html.match(/<title>([^<]+)<\/title>/i);
  if (!match) return null;
  const title = match[1]
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
  if (!title || /^(document|untitled|page)$/i.test(title)) return null;
  return title.slice(0, 80);
}

function splitFigmaPages(html: string): Piece[] | null {
  const matches = [...html.matchAll(/<!--\s*figma-page:\s*([^>]*?)\s*-->/gi)];
  if (matches.length < 2) return null;
  const pages: Piece[] = [];
  for (let i = 0; i < matches.length; i++) {
    const start = (matches[i].index ?? 0) + matches[i][0].length;
    const end = i + 1 < matches.length ? (matches[i + 1].index ?? html.length) : html.length;
    const name = matches[i][1].trim() || `Page ${i + 1}`;
    const chunk = html
      .slice(start, end)
      .replace(/<\/body>[\s\S]*$/i, "")
      .replace(/<\/html>[\s\S]*$/i, "");
    pages.push({ name: name.slice(0, 80), html: chunk, css: "" });
  }
  return pages;
}

function pageLabel(value: string): string {
  const cleaned = value.replace(/^page-/i, "").trim();
  if (/^(index|home)$/i.test(cleaned)) return "Home";
  return humanize(cleaned).slice(0, 80);
}

function matchingTagEnd(html: string, start: number, tagName: string): number {
  const tagRe = new RegExp(`</?${tagName}\\b[^>]*>`, "gi");
  tagRe.lastIndex = start;
  let depth = 0;
  let match: RegExpExecArray | null;
  while ((match = tagRe.exec(html))) {
    if (match[0][1] === "/") depth -= 1;
    else depth += 1;
    if (depth === 0) return match.index + match[0].length;
  }
  return html.length;
}

function ensureActive(chunk: string): string {
  if (/class\s*=\s*(["'])([^"']*)\1/i.test(chunk)) {
    return chunk.replace(/class\s*=\s*(["'])([^"']*)\1/i, (_full, quote: string, cls: string) => {
      const parts = new Set(cls.split(/\s+/).filter(Boolean));
      parts.add("active");
      parts.add("is-active");
      return `class=${quote}${[...parts].join(" ")}${quote}`;
    });
  }
  return chunk.replace(/^(<\w+\b)/i, '$1 class="active is-active"');
}

/**
 * Figma import strips <script>, so SPA-style .page{display:none} routing leaves
 * header/footer visible and the body blank. Force the exported page visible.
 */
export function revealForFigma(html: string): string {
  let out = String(html || "");
  out = out.replace(/<style\b[^>]*\bid=["']aiwp-figma-reveal["'][\s\S]*?<\/style>/gi, "");
  // Mark home-like wrappers active even when class appears before id.
  out = out.replace(
    /<(section|div|main|article)\b([^>]*\bid=["'](?:home|page-home)["'][^>]*)>/gi,
    (full, tag: string, attrs: string) => {
      if (/\b(active|is-active)\b/i.test(attrs)) return full;
      if (/\bclass\s*=/i.test(attrs)) {
        return `<${tag}${attrs.replace(/class\s*=\s*(["'])([^"']*)\1/i, (_m, q: string, c: string) => {
          const parts = new Set(c.split(/\s+/).filter(Boolean));
          parts.add("active");
          parts.add("is-active");
          return `class=${q}${[...parts].join(" ")}${q}`;
        })}>`;
      }
      return `<${tag}${attrs} class="active is-active">`;
    },
  );
  // If nothing is marked active (common after script strip), activate the first routable page.
  if (!/\b(active|is-active)\b/i.test(out)) {
    const first = findRoutablePages(out)[0];
    if (first) {
      const chunk = out.slice(first.start, first.end);
      out = out.slice(0, first.start) + ensureActive(chunk) + out.slice(first.end);
    }
  }
  // Nuclear override: SPA .page{display:none} must not win in the static Figma capture.
  // splitDataPages usually leaves one route per export; an unsplit doc may stack pages,
  // which is still better than a blank body between header and footer.
  const css =
    '<style id="aiwp-figma-reveal">' +
    ".page,[data-page],[data-key],#home,#page-home{display:block!important;visibility:visible!important;opacity:1!important;height:auto!important;max-height:none!important;overflow:visible!important}" +
    "</style>";
  if (/<\/head>/i.test(out)) return out.replace(/<\/head>/i, `${css}</head>`);
  if (/<body\b[^>]*>/i.test(out)) return out.replace(/<body\b[^>]*>/i, (m) => `${m}${css}`);
  return css + out;
}

type PageOpen = { name: string; tag: string; start: number; end: number };

function findRoutablePages(html: string): PageOpen[] {
  const opens: PageOpen[] = [];
  const re =
    /<(section|div|main|article)\b([^>]*?)>/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(html))) {
    const tag = match[1].toLowerCase();
    const attrs = match[2] || "";
    const dataPage = attrs.match(/\bdata-page\s*=\s*["']([^"']+)["']/i)?.[1];
    const dataKey = attrs.match(/\bdata-key\s*=\s*["']([^"']+)["']/i)?.[1];
    const id = attrs.match(/\bid\s*=\s*["']([^"']+)["']/i)?.[1];
    const hasPageClass = /\bclass\s*=\s*["'][^"']*\bpage\b[^"']*["']/i.test(attrs);
    if (!dataPage && !dataKey && !hasPageClass) continue;
    const name = dataPage || dataKey || id || `page-${opens.length + 1}`;
    const start = match.index ?? 0;
    opens.push({
      name,
      tag,
      start,
      end: matchingTagEnd(html, start, tag),
    });
  }
  // Prefer top-level routes: drop opens that start inside a previous open's range.
  const top: PageOpen[] = [];
  for (const open of opens) {
    const inside = top.some((parent) => open.start > parent.start && open.start < parent.end);
    if (!inside) top.push(open);
  }
  return top;
}

/**
 * AIWP prototypes often keep Home / About / Services in one document and hide
 * every section except the active one. Each routable .page / data-page becomes
 * its own export so Figma is not left with a display:none body.
 */
function splitDataPages(html: string): Piece[] | null {
  const slices = findRoutablePages(html);
  if (slices.length < 2) return null;
  const head = html.match(/<head\b[^>]*>[\s\S]*?<\/head>/i)?.[0] ?? "";
  const bodyOpen = html.match(/<body\b[^>]*>/i);
  const bodyStart = bodyOpen?.index != null ? bodyOpen.index + bodyOpen[0].length : 0;
  const prefix = html.slice(bodyStart, slices[0].start);
  const bodyClose = html.search(/<\/body>/i);
  const suffix = html.slice(slices[slices.length - 1].end, bodyClose >= 0 ? bodyClose : html.length);
  return slices.map((slice) => ({
    name: pageLabel(slice.name),
    html: `<!doctype html><html>${head}<body>${prefix}${ensureActive(html.slice(slice.start, slice.end))}${suffix}</body></html>`,
    css: "",
  }));
}

function splitDocuments(html: string): string[] | null {
  const parts = html
    .split(/(?=<!doctype\s+html\b|<html\b)/i)
    .map((part) => part.trim())
    .filter((part) => /<html\b|<body\b|<div\b|<section\b/i.test(part));
  return parts.length > 1 ? parts : null;
}

function specPages(phase: Record<string, unknown>): Piece[] {
  if (!Array.isArray(phase.pages)) return [];
  const pages: Piece[] = [];
  for (const page of phase.pages) {
    if (!page || typeof page !== "object") continue;
    const record = page as { name?: unknown; html?: unknown; css?: unknown };
    if (typeof record.html !== "string" || !record.html.trim()) continue;
    const name =
      typeof record.name === "string" && record.name.trim()
        ? record.name.trim().slice(0, 80)
        : "Page";
    pages.push({
      name,
      html: record.html,
      css: typeof record.css === "string" ? record.css : "",
    });
  }
  return pages;
}

function wordpressFiles(phase: Record<string, unknown>): Piece[] {
  const pack = phase.wordpress_package;
  if (!pack || typeof pack !== "object" || !Array.isArray((pack as { files?: unknown }).files)) {
    return [];
  }
  const pages: Piece[] = [];
  for (const file of (pack as { files: unknown[] }).files) {
    if (!file || typeof file !== "object") continue;
    const record = file as { name?: unknown; content?: unknown; html?: unknown; mime?: unknown };
    const name = typeof record.name === "string" ? record.name : "";
    const content =
      typeof record.content === "string"
        ? record.content
        : typeof record.html === "string"
          ? record.html
          : "";
    const mime = typeof record.mime === "string" ? record.mime : "";
    if (!content.trim()) continue;
    if (!/\.html?$/i.test(name) && !mime.includes("html")) continue;
    pages.push({ name: nameFromFile(name || "page.html"), html: content, css: "" });
  }
  return pages;
}

function slug(name: string, used: Set<string>): string {
  let base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  if (!base) base = "page";
  let id = base;
  let n = 2;
  while (used.has(id)) {
    id = `${base}-${n}`;
    n += 1;
  }
  used.add(id);
  return id;
}

function collectAssets(html: string, css: string): ExportPage["assets"] {
  const found = new Set<string>();
  const patterns = [
    /(?:src|poster)\s*=\s*["']([^"']+)["']/gi,
    /srcset\s*=\s*["']([^"']+)["']/gi,
    /url\(\s*["']?([^"')]+)["']?\s*\)/gi,
  ];
  const source = `${html}\n${css}`;
  for (const pattern of patterns) {
    for (const match of source.matchAll(pattern)) {
      const raw = match[1]?.trim();
      if (!raw) continue;
      const candidates = raw.includes(",")
        ? raw.split(",").map((part) => part.trim().split(/\s+/)[0] || "")
        : [raw];
      for (const url of candidates) {
        if (!url || !isSafeAssetUrl(url) || !looksLikeImageUrl(url)) continue;
        found.add(url);
        if (found.size >= MAX_ASSETS) {
          return [...found].map((value) => ({ url: value, base64: null, contentType: null }));
        }
      }
    }
  }
  return [...found].map((url) => ({ url, base64: null, contentType: null }));
}

function hasJavaScript(phase: Record<string, unknown>, prototypeHtml: string): boolean {
  if (/<script\b/i.test(prototypeHtml)) return true;
  if (typeof phase.production_javascript === "string" && phase.production_javascript.trim()) {
    return true;
  }
  const pack = phase.wordpress_package;
  return Boolean(
    pack &&
      typeof pack === "object" &&
      typeof (pack as { javascript?: unknown }).javascript === "string" &&
      (pack as { javascript: string }).javascript.trim(),
  );
}

export function buildExportPages(input: {
  title: string | null;
  prototypeHtml: string | null;
  designSpec: unknown;
}): { pages: ExportPage[]; warnings: string[] } {
  const warnings: string[] = [];
  const phase = phase1(input.designSpec);
  const css = sanitizeCss(sharedCss(phase));
  const prototype = input.prototypeHtml?.trim() || "";
  const pieces: Piece[] = [];

  if (prototype) {
    const commented = splitFigmaPages(prototype);
    const docs = commented ? null : splitDocuments(prototype);
    const dataPages = commented || docs ? null : splitDataPages(prototype);
    if (commented) {
      pieces.push(...commented);
    } else if (docs) {
      docs.forEach((html, index) => {
        pieces.push({
          name: titleFromHtml(html) || (index === 0 ? "Home" : `Page ${index + 1}`),
          html,
          css: "",
        });
      });
    } else if (dataPages) {
      pieces.push(...dataPages);
    } else {
      pieces.push({
        name: "Home",
        html: prototype,
        css: needsSharedCss(prototype) ? css : "",
      });
    }
  }

  const extras: Piece[] = [...specPages(phase), ...wordpressFiles(phase)];
  if (!pieces.length && typeof phase.production_html === "string" && phase.production_html.trim()) {
    extras.unshift({ name: "Home", html: phase.production_html, css });
  }
  const pack = phase.wordpress_package;
  if (
    !pieces.length &&
    pack &&
    typeof pack === "object" &&
    typeof (pack as { html?: unknown }).html === "string" &&
    (pack as { html: string }).html.trim()
  ) {
    extras.unshift({ name: input.title?.trim() || "Home", html: (pack as { html: string }).html, css });
  }

  const seen = new Set(pieces.map((piece) => fingerprint(piece.html)));
  for (const extra of extras) {
    const key = fingerprint(extra.html);
    if (!extra.html.trim() || seen.has(key)) continue;
    seen.add(key);
    pieces.push({
      ...extra,
      css: extra.css || (needsSharedCss(extra.html) ? css : ""),
    });
  }

  if (hasJavaScript(phase, prototype)) {
    warnings.push("JavaScript was removed and is not imported into Figma.");
  }

  const used = new Set<string>();
  const pages: ExportPage[] = [];
  for (const piece of pieces) {
    if (pages.length >= MAX_PAGES) {
      warnings.push("Only the first 12 pages were included.");
      break;
    }
    if (piece.html.length > MAX_HTML) {
      warnings.push(`${piece.name} was skipped because the HTML is too large.`);
      continue;
    }
    const html = sanitizeHtml(revealForFigma(piece.html));
    const pageCss = sanitizeCss(piece.css);
    pages.push({
      id: slug(piece.name, used),
      name: piece.name.slice(0, 80) || "Page",
      html,
      css: pageCss,
      assets: collectAssets(html, pageCss),
    });
  }

  return { pages, warnings };
}
