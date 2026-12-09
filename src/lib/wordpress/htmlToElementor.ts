/**
 * Convert approved prototype HTML into Elementor canvas data.
 * Uses container + HTML widget per section to preserve Design Review layout.
 * (Native heading/button extraction flattens premium layouts — not used here.)
 */

function eid(seed: string): string {
  let h = 0;
  const s = `aiwp|${seed}`;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return (h.toString(16) + "0000000").slice(0, 7);
}

function extractStyles(html: string): string {
  const parts: string[] = [];
  const re = /<style\b[^>]*>([\s\S]*?)<\/style>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    const css = String(m[1] || "").trim();
    if (css) parts.push(css);
  }
  return parts.join("\n\n");
}

function extractBodyInner(html: string): string {
  const m = html.match(/<body\b[^>]*>([\s\S]*)<\/body>/i);
  if (m) return String(m[1] || "").trim();
  return String(html || "")
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "")
    .replace(/<\/?(?:html|head|meta|link|title)[^>]*>/gi, "")
    .trim();
}

function slugify(s: string): string {
  return String(s || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

function sectionIdFromHtml(html: string, fallback: string): string {
  const id = html.match(/\bid=["']([^"']+)["']/i)?.[1];
  if (id) return slugify(id) || fallback;
  const page = html.match(/\bdata-page=["']([^"']+)["']/i)?.[1];
  if (page) return slugify(page) || fallback;
  return slugify(fallback);
}

function sectionLabel(html: string, tag: string, n: number): string {
  const hm = html.match(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/i);
  if (hm) {
    const text = String(hm[1] || "")
      .replace(/<[^>]+>/g, "")
      .replace(/\s+/g, " ")
      .trim();
    if (text) return text.slice(0, 48);
  }
  return `${tag.charAt(0).toUpperCase()}${tag.slice(1)} ${n}`;
}

function matchTopLevelBlocks(body: string, tagList: string[]) {
  const tags = tagList.join("|");
  const re = new RegExp(`<(${tags})\\b[^>]*>[\\s\\S]*?<\\/\\1>`, "gi");
  const out: Array<{ tag: string; html: string }> = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(body))) out.push({ tag: m[1].toLowerCase(), html: m[0] });
  return out;
}

function matchClassDivs(body: string, className: string): string[] {
  const re = new RegExp(
    `<div\\b[^>]*class=["'][^"']*\\b${className}\\b[^"']*["'][^>]*>[\\s\\S]*?<\\/div>`,
    "gi",
  );
  const out: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(body))) out.push(m[0]);
  return out;
}

export type ElementorSectionMeta = {
  id: string;
  label: string;
  kind: string;
  bytes?: number;
};

export type HtmlToElementorResult = {
  elements: Record<string, unknown>[];
  sections: ElementorSectionMeta[];
  mode: "elementor-section-html-widgets";
};

function htmlWidget(id: string, platformId: string, html: string) {
  return {
    id,
    elType: "widget",
    widgetType: "html",
    settings: {
      html,
      aiwp_platform_id: platformId,
    },
    elements: [],
  };
}

function containerHtml(
  sectionSeed: string,
  platformId: string,
  html: string,
  label: string,
) {
  return {
    id: eid(`c_${sectionSeed}`),
    elType: "container",
    isInner: false,
    settings: {
      flex_direction: "column",
      content_width: "full",
      aiwp_platform_id: platformId,
      _title: label || platformId,
      padding: {
        unit: "px",
        top: "0",
        right: "0",
        bottom: "0",
        left: "0",
        isLinked: true,
      },
    },
    elements: [htmlWidget(eid(`cw_${sectionSeed}`), `${platformId}_html`, html)],
  };
}

export function splitSections(html: string): Array<{
  id: string;
  label: string;
  html: string;
}> {
  const body = extractBodyInner(html);
  if (!body) return [];

  const landmarks = matchTopLevelBlocks(body, [
    "section",
    "header",
    "footer",
    "nav",
    "main",
  ]);
  if (landmarks.length) {
    return landmarks.map((b, i) => ({
      id: sectionIdFromHtml(b.html, `${b.tag}_${i + 1}`),
      label: sectionLabel(b.html, b.tag, i + 1),
      html: b.html,
    }));
  }

  const pages = matchClassDivs(body, "page");
  if (pages.length) {
    return pages.map((block, i) => ({
      id: sectionIdFromHtml(block, `page_${i + 1}`),
      label: sectionLabel(block, "page", i + 1),
      html: block,
    }));
  }

  const sections = matchClassDivs(body, "section");
  if (sections.length) {
    return sections.map((block, i) => ({
      id: sectionIdFromHtml(block, `section_${i + 1}`),
      label: sectionLabel(block, "section", i + 1),
      html: block,
    }));
  }

  return [];
}

export function htmlToElementor(
  html: string,
  title = "Website Design",
): HtmlToElementorResult {
  const css = extractStyles(html);
  let chunks = splitSections(html);
  const elements: Record<string, unknown>[] = [];
  const meta: ElementorSectionMeta[] = [];

  const push = (
    seed: string,
    platformId: string,
    label: string,
    inner: string,
    kind: string,
  ) => {
    let content = inner;
    if (kind === "style") {
      content +=
        '\n<style id="aiwp-elementor-force-visible">.page{display:block!important}.page.active{display:block!important}</style>\n';
    }
    elements.push(containerHtml(seed, platformId, content, label));
    meta.push({
      id: platformId,
      label,
      kind,
      bytes: String(inner || "").length,
    });
  };

  if (css.trim()) {
    push(
      "style",
      "aiwp_style",
      "Prototype CSS",
      `<style id="aiwp-prototype-css">\n${css}\n</style>`,
      "style",
    );
  }

  if (!chunks.length) {
    let body = extractBodyInner(html);
    if (!body.trim()) {
      body = `<main><h1>${String(title).replace(/</g, "")}</h1><p>Approved design package was empty.</p></main>`;
    }
    chunks = [{ id: "section_1", label: "Full page", html: body }];
  }

  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    const sid = chunk.id || `section_${i + 1}`;
    const clean = String(chunk.html || "").replace(
      /<script\b[^>]*>[\s\S]*?<\/script>/gi,
      "",
    );
    push(sid, sid, chunk.label || `Section ${i + 1}`, clean, "section");
  }

  return {
    elements,
    sections: meta,
    mode: "elementor-section-html-widgets",
  };
}
