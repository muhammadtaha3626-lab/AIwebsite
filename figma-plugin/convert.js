/**
 * Browser DOM extractor. Runs inside the Figma plugin UI iframe.
 * Generated JavaScript is not executed: callers must pass sanitized HTML
 * into a sandbox without allow-scripts.
 *
 * Keep isSafeAssetUrl aligned with src/lib/figma-export/assetUrl.ts.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.AIWPFigmaConvert = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const MAX_NODES = 700;
  const SKIP = new Set([
    "script",
    "style",
    "link",
    "meta",
    "title",
    "head",
    "noscript",
    "template",
    "base",
    "br",
    "wbr",
    "source",
    "track",
  ]);
  const SECTIONING = new Set([
    "section",
    "header",
    "footer",
    "nav",
    "main",
    "article",
    "form",
    "button",
    "a",
    "ul",
    "ol",
    "li",
  ]);

  function isSafeAssetUrl(url) {
    if (!url || url.length > 2000000) return false;
    if (String(url).indexOf("data:image/") === 0) {
      return /^data:image\/[a-z0-9.+-]+;base64,/i.test(url) && url.length <= 1500000;
    }
    let parsed;
    try {
      parsed = new URL(url);
    } catch (e) {
      return false;
    }
    if (parsed.protocol !== "https:") return false;
    if (parsed.username || parsed.password) return false;
    const host = String(parsed.hostname || "").replace(/^\[|\]$/g, "").toLowerCase();
    if (!host || host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) {
      return false;
    }
    const parts = host.split(".").map(Number);
    if (parts.length === 4 && parts.every((n) => n >= 0 && n <= 255)) {
      const a = parts[0];
      const b = parts[1];
      if (a === 10 || a === 127 || a === 0 || (a === 169 && b === 254)) return false;
      if (a === 192 && b === 168) return false;
      if (a === 172 && b >= 16 && b <= 31) return false;
    }
    if (host === "::1" || host.indexOf("fc") === 0 || host.indexOf("fd") === 0 || host.indexOf("fe80") === 0) {
      return false;
    }
    return true;
  }

  function sanitizeHtml(html) {
    return String(html || "")
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
      .replace(/<script\b[^>]*\/?>/gi, "")
      .replace(/<iframe\b[^>]*>[\s\S]*?<\/iframe>/gi, "")
      .replace(/<iframe\b[^>]*\/?>/gi, "")
      .replace(/<object\b[^>]*>[\s\S]*?<\/object>/gi, "")
      .replace(/<embed\b[^>]*\/?>/gi, "")
      .replace(/<base\b[^>]*\/?>/gi, "")
      .replace(/\s+on[a-z]+\s*=\s*("(?:[^"]*)"|'(?:[^']*)'|[^\s>]+)/gi, "")
      .replace(/javascript\s*:/gi, "");
  }

  function sanitizeCss(css) {
    return String(css || "")
      .replace(/@import\b[^;]*;?/gi, "")
      .replace(/javascript\s*:/gi, "")
      .replace(/expression\s*\(/gi, "blocked(")
      .slice(0, 500000);
  }

  function prepareSrcdoc(html, css, viewportWidth) {
    const width = Number(viewportWidth) || 1440;
    const safeHtml = sanitizeHtml(html);
    const safeCss = sanitizeCss(css);
    // AIWP multi-page prototypes hide .page until JS adds .active. Scripts are
    // stripped for Figma, which left header/footer visible and the body blank.
    const reveal =
      '<style id="aiwp-figma-reveal">' +
      ".page,[data-page],[data-key],#home,#page-home{display:block!important;visibility:visible!important;opacity:1!important;height:auto!important;max-height:none!important;overflow:visible!important}" +
      "</style>";
    const injected =
      '<meta name="viewport" content="width=' +
      width +
      '">' +
      '<style id="aiwp-export-css">html,body{margin:0;}' +
      safeCss +
      "</style>" +
      reveal;
    if (/<head[^>]*>/i.test(safeHtml)) {
      return safeHtml.replace(/<head[^>]*>/i, function (match) {
        return match + injected;
      });
    }
    if (/<html[^>]*>/i.test(safeHtml)) {
      return safeHtml.replace(/<html[^>]*>/i, function (match) {
        return match + "<head>" + injected + "</head>";
      });
    }
    return "<!doctype html><html><head>" + injected + "</head><body>" + safeHtml + "</body></html>";
  }

  function parsePx(value) {
    if (value == null) return 0;
    const n = parseFloat(String(value));
    return Number.isFinite(n) ? n : 0;
  }

  function round(n) {
    return Math.round(n * 100) / 100;
  }

  function parseColor(input) {
    if (!input) return null;
    const s = String(input).trim().toLowerCase();
    if (!s || s === "transparent" || s === "rgba(0, 0, 0, 0)") return null;
    const rgb = s.match(
      /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+%?))?\s*\)/,
    );
    if (rgb) {
      let a = 1;
      if (rgb[4] != null) a = rgb[4].endsWith("%") ? parseFloat(rgb[4]) / 100 : parseFloat(rgb[4]);
      if (!(a > 0)) return null;
      return {
        r: Number(rgb[1]) / 255,
        g: Number(rgb[2]) / 255,
        b: Number(rgb[3]) / 255,
        a: a,
      };
    }
    const hex = s.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/);
    if (!hex) return null;
    let h = hex[1];
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    return {
      r: parseInt(h.slice(0, 2), 16) / 255,
      g: parseInt(h.slice(2, 4), 16) / 255,
      b: parseInt(h.slice(4, 6), 16) / 255,
      a: 1,
    };
  }

  function clip(value, max) {
    const s = String(value || "").replace(/\s+/g, " ").trim();
    if (s.length <= max) return s;
    return s.slice(0, max - 1) + "…";
  }

  function humanize(value) {
    const clean = String(value || "").replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
    if (!clean) return "";
    return clean.replace(/\b\w/g, function (c) {
      return c.toUpperCase();
    });
  }

  function directText(el) {
    let s = "";
    const nodes = el.childNodes || [];
    for (let i = 0; i < nodes.length; i++) {
      if (nodes[i].nodeType === 3) s += nodes[i].textContent || "";
    }
    return s.replace(/\s+/g, " ").trim().slice(0, 8000);
  }

  function fontStyleName(weight, italic) {
    let base = "Regular";
    if (weight >= 700) base = "Bold";
    else if (weight >= 600) base = "Semi Bold";
    else if (weight >= 500) base = "Medium";
    else if (weight <= 300) base = "Light";
    if (!italic) return base;
    return base === "Regular" ? "Italic" : base + " Italic";
  }

  function fontCandidates(family, style) {
    const fam = family || "Inter";
    const list = [
      { family: fam, style: style },
      { family: fam, style: "Regular" },
      { family: "Inter", style: style },
      { family: "Inter", style: "Regular" },
    ];
    const seen = {};
    return list.filter(function (font) {
      const key = font.family + "\0" + font.style;
      if (seen[key]) return false;
      seen[key] = true;
      return true;
    });
  }

  function textProps(cs) {
    const family = String(cs.fontFamily || "Inter")
      .split(",")[0]
      .replace(/["']/g, "")
      .trim() || "Inter";
    const weight = parseInt(cs.fontWeight, 10) || 400;
    const italic = /italic/i.test(cs.fontStyle || "");
    const style = fontStyleName(weight, italic);
    const fontSize = parsePx(cs.fontSize) || 16;
    let lineHeight = null;
    if (cs.lineHeight && cs.lineHeight !== "normal") {
      if (String(cs.lineHeight).endsWith("px")) lineHeight = parsePx(cs.lineHeight);
      else if (parseFloat(cs.lineHeight)) lineHeight = Math.round(parseFloat(cs.lineHeight) * fontSize);
    }
    const align = String(cs.textAlign || "left").toLowerCase();
    return {
      fontSize: fontSize,
      fontFamily: family,
      fontStyle: style,
      fontWeight: weight,
      lineHeight: lineHeight,
      color: parseColor(cs.color) || { r: 0, g: 0, b: 0, a: 1 },
      textAlign: align === "center" || align === "right" || align === "justify" ? align : "left",
      fontCandidates: fontCandidates(family, style),
    };
  }

  function radii(el, cs, width, height) {
    function one(value, size) {
      const raw = String(value || "0");
      if (raw.trim().endsWith("%")) return (parseFloat(raw) / 100) * size;
      return parsePx(raw);
    }
    let tl = one(cs.borderTopLeftRadius, Math.min(width, height));
    let tr = one(cs.borderTopRightRadius, Math.min(width, height));
    let br = one(cs.borderBottomRightRadius, Math.min(width, height));
    let bl = one(cs.borderBottomLeftRadius, Math.min(width, height));
    if (!(tl || tr || br || bl)) {
      const inline = String((el && el.getAttribute && el.getAttribute("style")) || "");
      const match = inline.match(/border-radius\s*:\s*([^;]+)/i);
      if (match) {
        const value = match[1].trim();
        const n = value.endsWith("%")
          ? (parseFloat(value) / 100) * Math.min(width, height)
          : parsePx(value);
        tl = tr = br = bl = n;
      }
    }
    if (tl === tr && tr === br && br === bl) return round(tl);
    return [round(tl), round(tr), round(br), round(bl)];
  }

  function parseShadow(raw) {
    if (!raw || raw === "none") return null;
    const parts = String(raw).split(/,(?![^(]*\))/);
    for (let i = 0; i < parts.length; i++) {
      const piece = parts[i].trim();
      if (!piece || /inset/.test(piece)) continue;
      const colorMatch = piece.match(/rgba?\([^)]+\)|#[0-9a-f]{3,8}/i);
      const color = colorMatch ? parseColor(colorMatch[0]) : { r: 0, g: 0, b: 0, a: 0.25 };
      if (!color) continue;
      const nums = piece.match(/-?[\d.]+px/g);
      if (!nums || nums.length < 2) continue;
      return {
        x: parsePx(nums[0]),
        y: parsePx(nums[1]),
        blur: nums[2] ? parsePx(nums[2]) : 0,
        spread: nums[3] ? parsePx(nums[3]) : 0,
        color: color,
      };
    }
    return null;
  }

  function backgroundImageUrl(cs) {
    const raw = cs.backgroundImage;
    if (!raw || raw === "none") return null;
    const match = String(raw).match(/url\(\s*(['"]?)(.*?)\1\s*\)/i);
    if (!match) return null;
    return isSafeAssetUrl(match[2]) ? match[2] : null;
  }

  function boxOf(el, origin) {
    const rect = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    let width = rect.width;
    let height = rect.height;
    if (!(width > 1)) width = parsePx(cs.width);
    if (!(height > 1)) height = parsePx(cs.height);
    return {
      x: round(rect.left - origin.x),
      y: round(rect.top - origin.y),
      width: round(Math.max(0, width)),
      height: round(Math.max(0, height)),
      cs: cs,
    };
  }

  function warn(state, message) {
    if (state.warnings.length >= 40) return;
    if (state.warnings.indexOf(message) !== -1) return;
    state.warnings.push(message);
  }

  function nameFor(el, tag, text) {
    const explicit = el.getAttribute("data-figma-name") || el.getAttribute("aria-label");
    if (explicit) return clip(explicit, 60);
    if (tag === "button") return clip(text ? "Button: " + text : "Button", 60);
    if (/^h[1-6]$/.test(tag) && text) return clip(text, 60);
    const id = el.getAttribute("id");
    if (id) return clip(humanize(id), 60);
    const labelled = {
      header: "Header",
      nav: "Navigation",
      footer: "Footer",
      main: "Main",
      section: "Section",
      form: "Form",
      ul: "List",
      ol: "List",
    };
    if (labelled[tag]) return labelled[tag];
    const cls = String(el.getAttribute("class") || "")
      .split(/\s+/)
      .filter(Boolean)[0];
    if (cls) return clip(humanize(cls), 60);
    if (text) return clip(text, 60);
    return humanize(tag) || "Layer";
  }

  function isCircle(width, height, radius) {
    if (Math.abs(width - height) > 2 || width < 8) return false;
    const r = Array.isArray(radius) ? Math.min.apply(null, radius) : radius;
    return r >= width / 2 - 1;
  }

  function paddingOf(cs) {
    return {
      top: round(parsePx(cs.paddingTop)),
      right: round(parsePx(cs.paddingRight)),
      bottom: round(parsePx(cs.paddingBottom)),
      left: round(parsePx(cs.paddingLeft)),
    };
  }

  function walk(el, origin, state, viewportWidth) {
    if (!el || el.nodeType !== 1) return null;
    if (state.count >= MAX_NODES) {
      warn(state, "Layer limit reached. Remaining elements were skipped.");
      return null;
    }
    if (state.depth > 30) return null;
    const tag = String(el.tagName || "").toLowerCase();
    if (!tag || SKIP.has(tag)) return null;
    const peeked = getComputedStyle(el);
    if (peeked.display === "none" || peeked.visibility === "hidden") return null;
    if (parseFloat(peeked.opacity) === 0) return null;

    state.depth += 1;
    try {
      const box = boxOf(el, origin);
      const cs = box.cs;
      const text = directText(el);
      if (tag === "svg") {
        state.count += 1;
        return {
          type: "SVG",
          name: nameFor(el, tag, text) || "Vector",
          x: box.x,
          y: box.y,
          width: Math.max(box.width, 1),
          height: Math.max(box.height, 1),
          svg: String(el.outerHTML || "").replace(/<script[\s\S]*?<\/script>/gi, "").slice(0, 50000),
          children: [],
        };
      }

      let imageHref = null;
      if (tag === "img") {
        const src = el.getAttribute("src") || "";
        if (src && isSafeAssetUrl(src)) imageHref = src;
        else if (src) warn(state, (el.getAttribute("alt") || "Image") + ": image URL was blocked.");
      } else {
        const bg = backgroundImageUrl(cs);
        if (bg) imageHref = bg;
        else if (cs.backgroundImage && cs.backgroundImage !== "none" && /url\(/i.test(cs.backgroundImage)) {
          warn(state, nameFor(el, tag, text) + ": background image URL was blocked.");
        }
      }

      const background = parseColor(cs.backgroundColor);
      const strokeWeight = parsePx(cs.borderTopWidth);
      const strokeColor = strokeWeight >= 1 ? parseColor(cs.borderTopColor) : null;
      const shadow = parseShadow(cs.boxShadow);
      if (cs.boxShadow && /inset/.test(cs.boxShadow)) {
        warn(state, nameFor(el, tag, text) + ": inset shadows were not imported.");
      }
      const sides = ["borderRightWidth", "borderBottomWidth", "borderLeftWidth"];
      if (strokeWeight && sides.some((side) => Math.abs(parsePx(cs[side]) - strokeWeight) > 0.5)) {
        warn(state, nameFor(el, tag, text) + ": mixed border widths were simplified.");
      }

      const node = {
        type: "FRAME",
        name: nameFor(el, tag, text),
        x: box.x,
        y: box.y,
        width: box.width,
        height: box.height,
        background: background,
        radius: radii(el, cs, box.width || 1, box.height || 1),
        stroke: strokeColor ? { color: strokeColor, weight: round(strokeWeight) } : null,
        shadow: shadow,
        imageHref: imageHref,
        opacity: parseFloat(cs.opacity),
        clipsContent: cs.overflowX === "hidden" || cs.overflowY === "hidden",
        layoutMode: "NONE",
        padding: paddingOf(cs),
        children: [],
      };
      if (!(node.opacity >= 0) || node.opacity > 1) node.opacity = 1;

      if (tag === "img") {
        state.count += 1;
        node.type = "IMAGE";
        node.name = clip(el.getAttribute("alt") || "Image", 60);
        if (node.width < 1) node.width = parsePx(el.getAttribute("width")) || 120;
        if (node.height < 1) node.height = parsePx(el.getAttribute("height")) || 80;
        return node;
      }

      const kids = el.children || [];
      for (let i = 0; i < kids.length; i++) {
        const child = walk(kids[i], origin, state, viewportWidth);
        if (!child) continue;
        child.x = round(child.x - node.x);
        child.y = round(child.y - node.y);
        node.children.push(child);
      }

      const paint = Boolean(background || (node.stroke && node.stroke.weight >= 1) || shadow || imageHref);
      const props = textProps(cs);
      if (text && (paint || node.children.length)) {
        if (state.count < MAX_NODES) {
          state.count += 1;
          node.children.unshift({
            type: "TEXT",
            name: clip(text, 60),
            x: node.padding.left,
            y: node.padding.top,
            width: Math.max(8, node.width - node.padding.left - node.padding.right),
            height: Math.max(props.fontSize, node.height - node.padding.top - node.padding.bottom),
            text: text,
            fontSize: props.fontSize,
            fontFamily: props.fontFamily,
            fontStyle: props.fontStyle,
            fontWeight: props.fontWeight,
            lineHeight: props.lineHeight,
            color: props.color,
            textAlign: props.textAlign,
            fontCandidates: props.fontCandidates,
            children: [],
          });
        }
      } else if (text && !node.children.length) {
        node.type = "TEXT";
        node.text = text;
        node.fontSize = props.fontSize;
        node.fontFamily = props.fontFamily;
        node.fontStyle = props.fontStyle;
        node.fontWeight = props.fontWeight;
        node.lineHeight = props.lineHeight;
        node.color = props.color;
        node.textAlign = props.textAlign;
        node.fontCandidates = props.fontCandidates;
        if (node.width < 1) node.width = Math.min(viewportWidth || 720, 720);
        if (node.height < 1) node.height = Math.max(props.fontSize * 1.4, 16);
      }

      if (!text && !paint && !node.children.length) return null;

      if (!text && !paint && node.children.length === 1 && !SECTIONING.has(tag)) {
        const only = node.children[0];
        only.x = round(only.x + node.x);
        only.y = round(only.y + node.y);
        return only;
      }

      if (node.type === "FRAME" && !node.children.length && !text && paint) {
        node.type = isCircle(node.width, node.height, node.radius) ? "ELLIPSE" : "RECTANGLE";
      }

      if ((cs.display === "grid" || cs.display === "inline-grid") && node.type === "FRAME") {
        warn(state, node.name + ": CSS grid was placed with absolute positions.");
      }
      const flex = cs.display === "flex" || cs.display === "inline-flex";
      const dir = cs.flexDirection;
      if (flex && node.type === "FRAME" && node.children.length) {
        const outOfFlow = Array.prototype.some.call(kids, function (child) {
          const p = getComputedStyle(child).position;
          return p === "absolute" || p === "fixed";
        });
        if (dir === "row-reverse" || dir === "column-reverse" || cs.flexWrap === "wrap" || outOfFlow) {
          warn(state, node.name + ": flex layout was placed with absolute positions.");
        } else if (dir === "row" || dir === "column") {
          node.layoutMode = dir === "row" ? "HORIZONTAL" : "VERTICAL";
          const gap = dir === "row" ? cs.columnGap || cs.gap : cs.rowGap || cs.gap;
          node.itemSpacing = round(parsePx(gap === "normal" ? cs.gap : gap));
        }
      }

      let maxW = node.width;
      let maxH = node.height;
      for (let i = 0; i < node.children.length; i++) {
        const child = node.children[i];
        maxW = Math.max(maxW, child.x + child.width);
        maxH = Math.max(maxH, child.y + child.height);
      }
      if (node.width < 1) node.width = round(Math.max(maxW, 1));
      if (node.height < 1) node.height = round(Math.max(maxH, 1));
      state.count += 1;
      return node;
    } finally {
      state.depth -= 1;
    }
  }

  function extractDesignTree(doc, root, options) {
    const pageName = clip((options && options.pageName) || "Page", 80);
    const viewportWidth = Number(options && options.viewportWidth) || 1440;
    const state = { count: 0, depth: 0, warnings: [] };
    const rootRect = root.getBoundingClientRect();
    const origin = { x: rootRect.left, y: rootRect.top };
    const children = [];
    const kids = root.children || [];
    for (let i = 0; i < kids.length; i++) {
      const node = walk(kids[i], origin, state, viewportWidth);
      if (node) children.push(node);
    }
    const bg =
      parseColor(getComputedStyle(root).backgroundColor) ||
      (doc.documentElement ? parseColor(getComputedStyle(doc.documentElement).backgroundColor) : null);
    let height = 0;
    for (let i = 0; i < children.length; i++) {
      height = Math.max(height, children[i].y + children[i].height);
    }
    if (root.scrollHeight) height = Math.max(height, root.scrollHeight);
    return {
      type: "FRAME",
      name: pageName,
      x: 0,
      y: 0,
      width: viewportWidth,
      height: Math.min(20000, Math.max(round(height), 100)),
      background: bg,
      layoutMode: "NONE",
      children: children,
      warnings: state.warnings,
    };
  }

  return {
    extractDesignTree: extractDesignTree,
    prepareSrcdoc: prepareSrcdoc,
    isSafeAssetUrl: isSafeAssetUrl,
    fontCandidates: fontCandidates,
    sanitizeHtml: sanitizeHtml,
  };
});
