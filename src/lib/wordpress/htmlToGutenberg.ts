/**
 * Convert approved prototype HTML into editable Gutenberg block markup.
 */
// jsdom ships without bundled types in this repo's install
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { JSDOM } = require("jsdom") as {
  JSDOM: new (html?: string) => {
    window: { document: Document };
  };
};

function esc(text: string): string {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function escAttr(text: string): string {
  return esc(text).replace(/"/g, "&quot;");
}

function textOf(el: Element | null | undefined): string {
  return String(el?.textContent || "")
    .replace(/\s+/g, " ")
    .trim();
}

function innerHtml(el: Element | null | undefined): string {
  return String((el as HTMLElement | null | undefined)?.innerHTML || "").trim();
}

function extractCss(document: Document): string {
  return [...document.querySelectorAll("style")]
    .map((s) => s.textContent || "")
    .join("\n\n")
    .trim();
}

function isButtonLink(a: Element): boolean {
  const cls = String(a.getAttribute("class") || "");
  return /\bbtn\b|\bbutton\b|cta/i.test(cls);
}

function headingLevelFromClass(el: Element): number {
  const cls = String(el.getAttribute("class") || "");
  if (/hero-title|section-title/i.test(cls)) return 2;
  if (/menu-item-title|testimonial-author/i.test(cls)) return 3;
  return 2;
}

function blockHeading(level: number, text: string, extraClass = ""): string {
  const lv = Math.min(6, Math.max(1, level || 2));
  const cls = extraClass ? ` class="${escAttr(extraClass)}"` : "";
  return `<!-- wp:heading {"level":${lv}} -->\n<h${lv}${cls}>${esc(text)}</h${lv}>\n<!-- /wp:heading -->`;
}

function blockParagraph(htmlOrText: string, asHtml = false): string {
  const content = asHtml ? String(htmlOrText) : esc(htmlOrText);
  return `<!-- wp:paragraph -->\n<p>${content}</p>\n<!-- /wp:paragraph -->`;
}

function blockImage(src: string, alt = ""): string {
  if (!src) return "";
  return `<!-- wp:image {"sizeSlug":"large"} -->\n<figure class="wp-block-image size-large"><img src="${escAttr(src)}" alt="${escAttr(alt)}"/></figure>\n<!-- /wp:image -->`;
}

function blockButtons(anchors: Element[]): string {
  if (!anchors.length) return "";
  const items = anchors
    .map((a) => {
      const label = textOf(a) || "Button";
      const href = a.getAttribute("href") || "#";
      const cls = String(a.getAttribute("class") || "");
      return `<!-- wp:button -->\n<div class="wp-block-button"><a class="wp-block-button__link wp-element-button ${escAttr(cls)}" href="${escAttr(href)}">${esc(label)}</a></div>\n<!-- /wp:button -->`;
    })
    .join("\n");
  return `<!-- wp:buttons -->\n<div class="wp-block-buttons">\n${items}\n</div>\n<!-- /wp:buttons -->`;
}

function convertChildren(parent: Element | ParentNode, blocks: string[]): void {
  for (const child of Array.from(parent.childNodes || [])) {
    if (child.nodeType === 3) {
      const t = String(child.textContent || "")
        .replace(/\s+/g, " ")
        .trim();
      if (t) blocks.push(blockParagraph(t));
      continue;
    }
    if (child.nodeType === 1) convertNode(child as Element, blocks);
  }
}

function convertNode(el: Element, blocks: string[]): void {
  const tag = el.tagName.toLowerCase();
  if (tag === "script" || tag === "style" || tag === "noscript") return;

  if (/^h[1-6]$/.test(tag)) {
    blocks.push(blockHeading(Number(tag[1]), textOf(el)));
    return;
  }
  if (tag === "p") {
    const html = innerHtml(el);
    if (html) blocks.push(blockParagraph(html, true));
    return;
  }
  if (tag === "img") {
    blocks.push(
      blockImage(el.getAttribute("src") || "", el.getAttribute("alt") || ""),
    );
    return;
  }
  if (tag === "a" && isButtonLink(el)) {
    blocks.push(blockButtons([el]));
    return;
  }

  const cls = String(el.getAttribute("class") || "");
  if (/hero-title|section-title|menu-item-title/i.test(cls)) {
    blocks.push(blockHeading(headingLevelFromClass(el), textOf(el), cls));
    return;
  }
  if (
    /hero-desc|menu-item-desc|menu-item-price|testimonial-text|testimonial-author|about-content/i.test(
      cls,
    )
  ) {
    const html = innerHtml(el);
    if (html) blocks.push(blockParagraph(html, true));
    return;
  }
  if (/hero-cta/i.test(cls)) {
    const anchors = [...el.querySelectorAll("a")];
    if (anchors.length) blocks.push(blockButtons(anchors));
    return;
  }

  if (
    /menu-grid|hero-images|payment-methods|contact-grid|full-menu-grid/i.test(
      cls,
    )
  ) {
    const kids = [...el.children];
    if (!kids.length) return;
    const cols = kids
      .map((kid) => {
        const inner: string[] = [];
        convertChildren(kid, inner);
        if (!inner.length) {
          const t = textOf(kid);
          const img = kid.querySelector("img");
          if (img) {
            inner.push(
              blockImage(
                img.getAttribute("src") || "",
                img.getAttribute("alt") || "",
              ),
            );
          }
          if (t) inner.push(blockParagraph(t));
        }
        return `<!-- wp:column -->\n<div class="wp-block-column">\n${inner.join("\n")}\n</div>\n<!-- /wp:column -->`;
      })
      .join("\n");
    blocks.push(
      `<!-- wp:columns -->\n<div class="wp-block-columns">\n${cols}\n</div>\n<!-- /wp:columns -->`,
    );
    return;
  }

  if (tag === "form") {
    blocks.push(`<!-- wp:html -->\n${(el as HTMLElement).outerHTML}\n<!-- /wp:html -->`);
    return;
  }

  if (
    ["div", "section", "header", "footer", "main", "article", "nav"].includes(
      tag,
    )
  ) {
    convertChildren(el, blocks);
    return;
  }

  const html = (el as HTMLElement).outerHTML || "";
  if (html.length > 20) {
    blocks.push(`<!-- wp:html -->\n${html}\n<!-- /wp:html -->`);
  }
}

function wrapGroup(label: string, innerBlocks: string[], className = ""): string {
  const cls = className ? `,"className":${JSON.stringify(className)}` : "";
  return `<!-- wp:group {"tagName":"section","layout":{"type":"constrained"}${cls}} -->\n<section class="wp-block-group ${escAttr(className)}"><!-- wp:heading {"level":3} -->\n<h3>${esc(label)}</h3>\n<!-- /wp:heading -->\n${innerBlocks.join("\n")}\n</section>\n<!-- /wp:group -->`;
}

export function htmlToGutenberg(
  html: string,
  options: { title?: string } = {},
): { content: string; css: string; blockCount: number } {
  const title = options.title || "Website";
  const dom = new JSDOM(String(html || ""));
  const { document } = dom.window;

  for (const el of document.querySelectorAll("[style]")) {
    const style = el.getAttribute("style") || "";
    if (/display\s*:\s*none/i.test(style)) {
      el.setAttribute(
        "style",
        style.replace(/display\s*:\s*none;?/gi, "").trim(),
      );
    }
  }

  const css = extractCss(document);
  const body = document.body;
  const blocks: string[] = [];

  if (css) {
    const scoped = `/* AIWP approved design styles */\n${css}\n.wp-block-button__link.btn{background:#e94e2e;color:#fff;border-radius:999px}.wp-block-button__link.outline{background:transparent;color:#e94e2e;border:2px solid #e94e2e}.wp-block-button__link.secondary{background:#3cb371;color:#fff}`;
    blocks.push(
      `<!-- wp:html -->\n<style id="aiwp-design-css">\n${scoped}\n</style>\n<!-- /wp:html -->`,
    );
  }

  blocks.push(blockHeading(1, title));

  const header = body.querySelector("header");
  if (header) {
    const inner: string[] = [];
    const logo = header.querySelector(".logo");
    if (logo) {
      const img = logo.querySelector("img");
      if (img) {
        inner.push(
          blockImage(
            img.getAttribute("src") || "",
            img.getAttribute("alt") || title,
          ),
        );
      }
      inner.push(
        blockHeading(2, textOf(logo).replace(/\s+/g, " ").trim() || title),
      );
    }
    const navLinks = [...header.querySelectorAll("nav a")];
    if (navLinks.length) {
      inner.push(
        blockParagraph(
          navLinks
            .map(
              (a) =>
                `<a href="${escAttr(a.getAttribute("href") || "#")}">${esc(textOf(a))}</a>`,
            )
            .join(" · "),
          true,
        ),
      );
    }
    blocks.push(wrapGroup("Header / Navigation", inner, "aiwp-header"));
  }

  const sections = [
    ...body.querySelectorAll("main > section, body > section"),
  ];
  if (!sections.length) {
    convertChildren(body, blocks);
  } else {
    for (const section of sections) {
      const id = section.getAttribute("id") || "section";
      const label =
        textOf(
          section.querySelector("h1,h2,h3,.section-title,.hero-title"),
        ) || id;
      const inner: string[] = [];
      convertChildren(section, inner);
      blocks.push(wrapGroup(label, inner, `aiwp-section aiwp-${id}`));
    }
  }

  const footer = body.querySelector("footer");
  if (footer) {
    const inner: string[] = [];
    convertChildren(footer, inner);
    blocks.push(wrapGroup("Footer", inner, "aiwp-footer"));
  }

  const content = blocks.filter(Boolean).join("\n\n");
  return { content, css, blockCount: blocks.length };
}
