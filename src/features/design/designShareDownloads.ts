/** Client-side helpers to share design previews with clients (PNG / PDF). */

function isUsableLabel(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return false;
  // Guard against historically stringified objects saved into title/summary.
  if (/^\[object\s+.+"\]$/i.test(trimmed) || trimmed === "[object Object]") {
    return false;
  }
  return true;
}

export function safeDisplayText(value: unknown, fallback = "Design concept"): string {
  if (typeof value === "string" && isUsableLabel(value)) return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    for (const key of [
      "text",
      "label",
      "name",
      "title",
      "value",
      "headline",
      "heading",
      "business_name",
      "site_name",
    ]) {
      const nested = record[key];
      if (typeof nested === "string" && isUsableLabel(nested)) return nested.trim();
    }
  }
  return fallback;
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Revoking immediately can cancel the download in Chromium.
  window.setTimeout(() => URL.revokeObjectURL(url), 4_000);
}

function dataUrlToBlob(dataUrl: string): Blob {
  const [header, payload] = dataUrl.split(",");
  if (!header || payload == null) {
    throw new Error("Invalid preview data URL.");
  }
  const isBase64 = /;base64/i.test(header);
  const mime = header.match(/^data:([^;,]+)/i)?.[1] || "application/octet-stream";
  if (isBase64) {
    const binary = atob(payload);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: mime });
  }
  return new Blob([decodeURIComponent(payload)], { type: mime });
}

export function downloadDataUrl(dataUrl: string, filename: string) {
  triggerBlobDownload(dataUrlToBlob(dataUrl), filename);
}

export function downloadTextFile(
  filename: string,
  content: string,
  mime = "text/plain",
) {
  triggerBlobDownload(
    new Blob([content], { type: `${mime};charset=utf-8` }),
    filename,
  );
}

/** Embed a JPEG in a single-page PDF sized to the image (points). */
export function jpegBytesToPdf(
  jpegBytes: Uint8Array,
  widthPx: number,
  heightPx: number,
): Blob {
  const widthPt = Math.max(1, Math.round(widthPx * 0.75));
  const heightPt = Math.max(1, Math.round(heightPx * 0.75));
  const encoder = new TextEncoder();

  const parts: Uint8Array[] = [];
  const offsets: number[] = [];
  let cursor = 0;

  const pushAscii = (text: string) => {
    const chunk = encoder.encode(text);
    parts.push(chunk);
    cursor += chunk.length;
  };

  const pushBinary = (bytes: Uint8Array) => {
    parts.push(bytes);
    cursor += bytes.length;
  };

  pushAscii("%PDF-1.4\n");

  offsets[1] = cursor;
  pushAscii("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");

  offsets[2] = cursor;
  pushAscii("2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n");

  offsets[3] = cursor;
  pushAscii(
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${widthPt} ${heightPt}] /Contents 4 0 R /Resources << /XObject << /Im0 5 0 R >> >> >>\nendobj\n`,
  );

  const contentStream = `q\n${widthPt} 0 0 ${heightPt} 0 0 cm\n/Im0 Do\nQ\n`;
  offsets[4] = cursor;
  pushAscii(
    `4 0 obj\n<< /Length ${encoder.encode(contentStream).length} >>\nstream\n${contentStream}endstream\nendobj\n`,
  );

  offsets[5] = cursor;
  pushAscii(
    `5 0 obj\n<< /Type /XObject /Subtype /Image /Width ${widthPx} /Height ${heightPx} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`,
  );
  pushBinary(jpegBytes);
  pushAscii("\nendstream\nendobj\n");

  const xrefStart = cursor;
  pushAscii(`xref\n0 6\n0000000000 65535 f \n`);
  for (let i = 1; i <= 5; i += 1) {
    pushAscii(`${String(offsets[i]).padStart(10, "0")} 00000 n \n`);
  }
  pushAscii(
    `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`,
  );

  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const pdf = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    pdf.set(part, offset);
    offset += part.length;
  }
  return new Blob([pdf], { type: "application/pdf" });
}

async function loadImage(src: string): Promise<HTMLImageElement> {
  const img = new Image();
  // Helps some SVG/data-url cases decode before canvas draw.
  img.decoding = "async";
  await new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(new Error("Timed out loading design preview image."));
    }, 12_000);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve();
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      reject(new Error("Failed to load design preview image."));
    };
    img.src = src;
  });
  if ((img.naturalWidth || img.width) < 1 || (img.naturalHeight || img.height) < 1) {
    throw new Error("Design preview image is empty.");
  }
  return img;
}

function canvasToJpegBytes(
  canvas: HTMLCanvasElement,
  quality = 0.92,
): Uint8Array {
  const jpegDataUrl = canvas.toDataURL("image/jpeg", quality);
  const base64 = jpegDataUrl.split(",")[1];
  if (!base64) throw new Error("Could not encode preview for PDF.");
  const binary = atob(base64);
  const jpegBytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    jpegBytes[i] = binary.charCodeAt(i);
  }
  return jpegBytes;
}

function fitCanvasSize(width: number, height: number) {
  const maxEdge = 4096;
  const safeW = Math.max(1, Math.round(width));
  const safeH = Math.max(1, Math.round(height));
  const scale = Math.min(1, maxEdge / safeW, maxEdge / safeH);
  return {
    width: Math.max(1, Math.round(safeW * scale)),
    height: Math.max(1, Math.round(safeH * scale)),
  };
}

function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error("Could not encode design preview as PNG."));
        return;
      }
      resolve(blob);
    }, "image/png");
  });
}

export async function downloadPngFromDataUrl(
  dataUrl: string,
  filename: string,
): Promise<void> {
  if (!dataUrl.startsWith("data:image/")) {
    throw new Error("PNG preview is not available for this design yet.");
  }
  const img = await loadImage(dataUrl);
  const fitted = fitCanvasSize(
    img.naturalWidth || img.width || 1280,
    img.naturalHeight || img.height || 720,
  );
  const canvas = document.createElement("canvas");
  canvas.width = fitted.width;
  canvas.height = fitted.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not available in this browser.");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const pngBlob = await canvasToPngBlob(canvas);
  triggerBlobDownload(
    pngBlob,
    filename.endsWith(".png") ? filename : `${filename}.png`,
  );
}

export async function downloadPdfFromImageDataUrl(
  dataUrl: string,
  filename: string,
): Promise<void> {
  if (!dataUrl.startsWith("data:image/")) {
    throw new Error("PDF export needs a design preview image.");
  }

  const img = await loadImage(dataUrl);
  const fitted = fitCanvasSize(
    img.naturalWidth || img.width || 1280,
    img.naturalHeight || img.height || 720,
  );
  const canvas = document.createElement("canvas");
  canvas.width = fitted.width;
  canvas.height = fitted.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not available in this browser.");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  const jpegBytes = canvasToJpegBytes(canvas);
  const pdfBlob = jpegBytesToPdf(jpegBytes, canvas.width, canvas.height);
  triggerBlobDownload(
    pdfBlob,
    filename.endsWith(".pdf") ? filename : `${filename}.pdf`,
  );
}

function buildSrcDoc(html: string) {
  const trimmed = html.trim();
  if (/<html[\s>]/i.test(trimmed) || /<!doctype/i.test(trimmed)) {
    return trimmed;
  }
  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <style>html,body{margin:0;padding:0;background:#fff;}</style>
  </head>
  <body>${trimmed}</body>
</html>`;
}

function collectPrototypeNavTargets(html: string): Set<string> {
  const out = new Set<string>();
  const re =
    /(?:href=["']#\/?([^"'#?]+)|data-nav=["']([^"']+))["']/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    const raw = String(m[1] || m[2] || "")
      .trim()
      .toLowerCase();
    if (!raw) continue;
    if (raw.startsWith("property/")) out.add(`property:${raw.slice(9)}`);
    else out.add(raw.split("/")[0] || "");
  }
  return out;
}

function hasPrototypePageId(html: string, names: string[]): boolean {
  return names.some((n) =>
    new RegExp(`\\bid=["']${n}["']`, "i").test(html),
  );
}

/** Inject About/Contact/property stubs when nav links point at missing pages. */
export function ensurePrototypeNavPages(html: string): string {
  let out = String(html || "");
  if (!out) return out;

  // Salvage prior truncations where a <script> was spliced into a broken tag.
  if (/<img[^>]*src=["'][^"']*<script/i.test(out) || /<[^>]*<script/i.test(out)) {
    const lower = out.toLowerCase();
    const cut = Math.max(
      lower.lastIndexOf("</div></div></div>"),
      lower.lastIndexOf("</section></div>"),
    );
    if (cut > 5000) {
      const closeLen =
        cut === lower.lastIndexOf("</div></div></div>")
          ? 18
          : cut === lower.lastIndexOf("</section></div>")
            ? 16
            : 6;
      out = out.slice(0, cut + closeLen);
    }
    out = out.replace(/<[^>]*$/, "");
  }

  const wants = collectPrototypeNavTargets(out);
  const brand =
    out
      .match(/<title[^>]*>([^<]+)<\/title>/i)?.[1]
      ?.replace(/Website design concept/i, "")
      .trim() || "Our Company";
  const chunks: string[] = [];

  if (
    (wants.has("about") || wants.has("about-us")) &&
    !hasPrototypePageId(out, ["about", "page-about", "about-us"])
  ) {
    chunks.push(`<div class="page" id="page-about" data-page="about" data-key="about">
  <div class="banner" style="background-image:url('https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=1920&q=80')">
    <div class="container"><h1>About <em>Us</em></h1><p>Our story, values, and the team behind ${brand}.</p></div>
  </div>
  <section class="pad"><div class="container">
    <div class="sec-head"><h2>Who We Are</h2><div class="bar"></div>
    <p>We help clients find exceptional homes with clear guidance, honest advice, and a premium end-to-end experience.</p></div>
    <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:24px">
      <article class="card"><div class="body"><h3>Client-first service</h3><p>Every recommendation is tailored to your lifestyle, budget, and timeline.</p></div></article>
      <article class="card"><div class="body"><h3>Local expertise</h3><p>Deep market knowledge across neighborhoods, pricing, and negotiation.</p></div></article>
      <article class="card"><div class="body"><h3>Premium portfolio</h3><p>Curated listings chosen for design quality, location, and long-term value.</p></div></article>
    </div>
    <div style="text-align:center;margin-top:40px"><a href="#/contact" class="btn">Talk to our team</a></div>
  </div></section>
</div>`);
  }

  if (
    (wants.has("contact") || wants.has("contact-us")) &&
    !hasPrototypePageId(out, ["contact", "page-contact", "contact-us"])
  ) {
    chunks.push(`<div class="page" id="page-contact" data-page="contact" data-key="contact">
  <div class="banner" style="background-image:url('https://images.unsplash.com/photo-1560518883-ce09059eeffa?auto=format&fit=crop&w=1920&q=80')">
    <div class="container"><h1>Contact <em>Us</em></h1><p>Tell us what you are looking for — we respond within 24 hours.</p></div>
  </div>
  <section class="pad"><div class="container" style="max-width:760px">
    <div class="sec-head"><h2>Get in Touch</h2><div class="bar"></div><p>Call, email, or send a message and a specialist will follow up.</p></div>
    <form onsubmit="event.preventDefault();alert('Thanks — we will contact you shortly.');return false;" style="display:grid;gap:14px">
      <input required placeholder="Full name" style="padding:14px 16px;border:1px solid #ddd;border-radius:8px;font:inherit"/>
      <input required type="email" placeholder="Email" style="padding:14px 16px;border:1px solid #ddd;border-radius:8px;font:inherit"/>
      <input placeholder="Phone" style="padding:14px 16px;border:1px solid #ddd;border-radius:8px;font:inherit"/>
      <textarea required rows="5" placeholder="How can we help?" style="padding:14px 16px;border:1px solid #ddd;border-radius:8px;font:inherit"></textarea>
      <button class="btn" type="submit">Send Message</button>
    </form>
    <p style="margin-top:24px;opacity:.8">Email: hello@example.com · Phone: (555) 010-2000</p>
  </div></section>
</div>`);
  }

  for (const token of wants) {
    if (!token.startsWith("property:")) continue;
    const slug = token.slice("property:".length);
    if (!slug) continue;
    if (hasPrototypePageId(out, [`page-${slug}`, `page-property-${slug}`, slug])) {
      continue;
    }
    const title = slug
      .replace(/-/g, " ")
      .replace(/\b\w/g, (c) => c.toUpperCase());
    chunks.push(`<div class="page" id="page-${slug}" data-page="${slug}" data-key="${slug}">
  <div class="container detail" style="padding:40px 20px">
    <div class="crumb"><a href="#/properties">← Back to Properties</a> / ${title}</div>
    <h1>${title}</h1>
    <p>Full details for this listing are being finalized. Contact us to schedule a private viewing.</p>
    <div class="actions" style="margin-top:24px"><a href="#/contact" class="btn">Inquire Now</a> <a href="#/properties" class="btn btn-outline">Back to Listings</a></div>
  </div>
</div>`);
  }

  if (!chunks.length) return out;
  const missing = chunks.join("\n");
  if (/<footer[\s>]/i.test(out)) return out.replace(/<footer[\s>]/i, `${missing}<footer`);
  if (/<\/body>/i.test(out)) return out.replace(/<\/body>/i, `${missing}</body>`);
  return `${out}${missing}`;
}

/**
 * Make prototype HTML safe to preview inside a sandboxed srcDoc iframe.
 * Relative links would otherwise navigate into the host Next.js app
 * (e.g. Design Review). Force in-page hash navigation instead.
 */
export function preparePrototypeHtmlForPreview(html: string): string {
  let out = ensurePrototypeNavPages(String(html || "").trim());
  if (!out) return out;

  // Never let prototype links break out of the preview iframe.
  out = out.replace(
    /\s+target=["'](_parent|_top|_blank)["']/gi,
    ' target="_self"',
  );

  // Resolve common hash-router style links (#/, #/about) to page ids used
  // by generated prototypes (home / page-home / about / page-about...).
  const ids = new Set(
    [...out.matchAll(/\bid=["']([^"']+)["']/gi)].map((m) => m[1]),
  );
  const resolvePageId = (raw: string) => {
    let token = String(raw || "")
      .trim()
      .replace(/^#/, "")
      .replace(/^\/+/, "")
      .toLowerCase();
    if (!token || token === "index" || token === "index.html") token = "home";
    if (token.startsWith("property/")) {
      const slug = token.slice("property/".length);
      const options = [
        `page-${slug}`,
        `page-property-${slug}`,
        slug,
      ];
      for (const id of options) if (ids.has(id)) return id;
      return `page-${slug}`;
    }
    token = token.split("/")[0] || "home";
    const aliases: Record<string, string[]> = {
      home: ["home", "page-home"],
      about: ["about", "page-about", "about-us"],
      contact: ["contact", "page-contact", "contact-us"],
      properties: ["properties", "page-properties", "listings"],
    };
    const options = aliases[token] || [token, `page-${token}`];
    for (const id of options) if (ids.has(id)) return id;
    return options[0];
  };

  out = out.replace(/href=["']([^"']+)["']/gi, (full, href: string) => {
    const h = String(href || "").trim();
    if (
      !h ||
      /^https?:/i.test(h) ||
      /^mailto:/i.test(h) ||
      /^tel:/i.test(h) ||
      h.startsWith("data:")
    ) {
      return full;
    }
    if (h.startsWith("#")) return `href="#${resolvePageId(h)}"`;
    // Relative paths like /about must stay inside the prototype.
    return `href="#${resolvePageId(h)}"`;
  });

  // Critical CSS fallback: if JS fails, still show the home page.
  // Once the router marks <html class="aiwp-routed">, only .active pages show
  // (so About/Contact/Properties can actually replace Home).
  const fallbackCss = `<style id="aiwp-preview-page-fallback">
.page{display:none!important}
.page.active,.page.is-active{display:block!important}
html:not(.aiwp-routed) #home,html:not(.aiwp-routed) #page-home{display:block!important}
</style>`;
  if (/<\/head>/i.test(out)) {
    out = out.replace(/<\/head>/i, `${fallbackCss}</head>`);
  } else {
    out = fallbackCss + out;
  }

  // Ensure home page is marked active in markup.
  out = out.replace(
    /(<[^>]*\bid=["'](?:home|page-home)["'][^>]*class=["'])([^"']*)(["'])/i,
    (_full, pre: string, cls: string, post: string) => {
      const next = /\b(active|is-active)\b/i.test(cls)
        ? cls
        : `${cls} active is-active`.trim();
      return `${pre}${next}${post}`;
    },
  );
  out = out.replace(
    /(<[^>]*class=["'])([^"']*)(["'][^>]*\bid=["'](?:home|page-home)["'])/i,
    (_full, pre: string, cls: string, post: string) => {
      const next = /\b(active|is-active)\b/i.test(cls)
        ? cls
        : `${cls} active is-active`.trim();
      return `${pre}${next}${post}`;
    },
  );

  // Safe in-page router (no fragile escaped regexes).
  const router = `<script>(function(){
try{document.documentElement.classList.add('aiwp-routed')}catch(e){}
function qs(s,r){return (r||document).querySelector(s)}
function qsa(s,r){return Array.prototype.slice.call((r||document).querySelectorAll(s))}
function norm(v){return String(v||'').replace(/^#/,'').replace(/^\\/+/,'').toLowerCase()}
function pageMatches(p,target){
  if(!p||!target) return false;
  var id=String(p.id||'').toLowerCase();
  var key=String(p.getAttribute('data-key')||p.getAttribute('data-page')||'').toLowerCase();
  var bare=id.replace(/^page-/,'');
  var t=String(target).toLowerCase();
  var tBare=t.replace(/^page-/,'');
  if(tBare.indexOf('property-')===0) tBare=tBare.slice('property-'.length);
  return id===t || id===('page-'+t) || id===('page-'+tBare) || id===('page-property-'+tBare) || bare===t || bare===tBare || key===t || key===tBare;
}
function showPage(raw){
  var pages=qsa('.page,[data-page],[data-key]');
  var target=norm(raw)||'home';
  if(target.indexOf('property/')===0){
    target=target.slice('property/'.length);
  } else {
    target=target.split('/')[0]||'home';
  }
  if(!pages.length){
    var el=document.getElementById(target)||document.getElementById('page-'+target)||document.getElementById('page-property-'+target);
    if(el) el.scrollIntoView({behavior:'smooth',block:'start'});
    return;
  }
  var found=false;
  pages.forEach(function(p){
    var on=pageMatches(p,target);
    if(on) found=true;
    p.classList.toggle('active',on);
    p.classList.toggle('is-active',on);
    p.style.setProperty('display', on ? 'block' : 'none', 'important');
  });
  if(!found){
    var home=qs('#page-home,#home,[data-key="home"]')||pages[0];
    if(home){
      home.classList.add('active');
      home.classList.add('is-active');
      home.style.setProperty('display','block','important');
    }
  }
  try{window.scrollTo(0,0)}catch(e){}
}
function normalizeHref(href){
  href=String(href||'').trim();
  if(!href) return 'home';
  if(/^https?:/i.test(href)||/^mailto:/i.test(href)||/^tel:/i.test(href)) return null;
  if(href.charAt(0)==='#'){
    var h=norm(href);
    if(!h) return 'home';
    if(h.indexOf('property/')===0) return h.slice('property/'.length);
    return h.split('/')[0]||'home';
  }
  return norm(href).split('/')[0]||'home';
}
function fromHash(){showPage((location.hash||'#home'))}
document.addEventListener('click',function(e){
  var t=e.target;
  var a=t && t.closest ? t.closest('a') : null;
  if(!a) return;
  var href=a.getAttribute('href');
  if(href==null) return;
  var id=normalizeHref(href);
  if(id==null) return;
  e.preventDefault();
  e.stopPropagation();
  a.setAttribute('target','_self');
  var next='#'+id;
  if(location.hash!==next) location.hash=next;
  else showPage(id);
},true);
window.addEventListener('hashchange',fromHash);
var burger=qs('#burger,.burger');
if(burger){
  burger.addEventListener('click',function(ev){
    ev.preventDefault();
    burger.classList.toggle('open');
    var nav=qs('#navlinks,.nav-links,nav .links,#mmenu,.mobile-menu');
    if(nav){
      nav.classList.toggle('open');
      nav.style.display=nav.classList.contains('open')?'flex':'';
    }
  });
}
fromHash();
})();</script>`;

  // Replace prior routers, then inject the safe one.
  out = out.replace(/<script\b[\s\S]*?<\/script>/gi, (block) =>
    /showPage\(|location\.hash|hashchange/i.test(block) ? "" : block,
  );
  if (/<\/body>/i.test(out)) out = out.replace(/<\/body>/i, `${router}</body>`);
  else out += router;

  return out;
}

async function waitForIframeLoad(iframe: HTMLIFrameElement) {
  await new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(() => resolve(), 2_000);
    iframe.onload = () => {
      window.clearTimeout(timer);
      resolve();
    };
    iframe.onerror = () => {
      window.clearTimeout(timer);
      reject(new Error("Failed to load HTML design for PDF export."));
    };
  });
  await new Promise((resolve) => window.setTimeout(resolve, 200));
}

function sanitizeExportRoot(root: HTMLElement) {
  root
    .querySelectorAll("script, iframe, object, embed, link, meta")
    .forEach((node) => node.remove());
  root.querySelectorAll("*").forEach((node) => {
    for (const attr of Array.from(node.attributes)) {
      if (/^on/i.test(attr.name)) node.removeAttribute(attr.name);
    }
  });
}

/** Rasterize design HTML to a canvas via html2canvas. */
export async function rasterizeHtmlToCanvas(
  html: string,
  viewportWidth = 1280,
): Promise<HTMLCanvasElement> {
  const iframe = document.createElement("iframe");
  // Scripts stay blocked; same-origin lets html2canvas read the prototype DOM.
  iframe.setAttribute("sandbox", "allow-same-origin");
  iframe.setAttribute("title", "Design export renderer");
  iframe.style.position = "fixed";
  iframe.style.left = "-10000px";
  iframe.style.top = "0";
  iframe.style.width = `${viewportWidth}px`;
  iframe.style.height = "900px";
  iframe.style.border = "0";
  iframe.style.opacity = "0";
  iframe.style.pointerEvents = "none";
  iframe.srcdoc = buildSrcDoc(html);
  document.body.appendChild(iframe);

  try {
    await waitForIframeLoad(iframe);
    const doc = iframe.contentDocument;
    const target = doc?.body || doc?.documentElement;
    if (!doc || !target) {
      throw new Error("Could not access HTML design for export.");
    }

    sanitizeExportRoot(target as HTMLElement);

    const rawWidth = Math.max(
      viewportWidth,
      doc.documentElement.scrollWidth || 0,
      doc.body?.scrollWidth || 0,
    );
    const rawHeight = Math.max(
      720,
      doc.documentElement.scrollHeight || 0,
      doc.body?.scrollHeight || 0,
    );
    const fitted = fitCanvasSize(rawWidth, Math.min(rawHeight, 14000));
    iframe.style.width = `${fitted.width}px`;
    iframe.style.height = `${fitted.height}px`;
    await new Promise((resolve) => window.setTimeout(resolve, 120));

    const { default: html2canvas } = await import("html2canvas");
    return await html2canvas(target, {
      backgroundColor: "#ffffff",
      width: fitted.width,
      height: fitted.height,
      windowWidth: fitted.width,
      windowHeight: fitted.height,
      scale: 1,
      useCORS: true,
      logging: false,
      imageTimeout: 5_000,
    });
  } catch (err) {
    throw new Error(
      err instanceof Error
        ? `Could not render HTML design for download (${err.message}).`
        : "Could not render HTML design for download.",
    );
  } finally {
    iframe.remove();
  }
}

export async function rasterizeHtmlToJpeg(
  html: string,
  viewportWidth = 1280,
): Promise<{ jpegBytes: Uint8Array; width: number; height: number }> {
  const canvas = await rasterizeHtmlToCanvas(html, viewportWidth);
  return {
    jpegBytes: canvasToJpegBytes(canvas),
    width: canvas.width,
    height: canvas.height,
  };
}

export async function downloadPngFromHtml(
  html: string,
  filename: string,
  viewportWidth = 1280,
): Promise<void> {
  const canvas = await rasterizeHtmlToCanvas(html, viewportWidth);
  const pngBlob = await canvasToPngBlob(canvas);
  triggerBlobDownload(
    pngBlob,
    filename.endsWith(".png") ? filename : `${filename}.png`,
  );
}

export async function downloadPdfFromHtml(
  html: string,
  filename: string,
  viewportWidth = 1280,
): Promise<void> {
  const raster = await rasterizeHtmlToJpeg(html, viewportWidth);
  const pdfBlob = jpegBytesToPdf(
    raster.jpegBytes,
    raster.width,
    raster.height,
  );
  triggerBlobDownload(
    pdfBlob,
    filename.endsWith(".pdf") ? filename : `${filename}.pdf`,
  );
}

export function pickPreviewImageUrl(input: {
  desktop?: string | null;
  mobile?: string | null;
  current?: string | null;
}): string | null {
  for (const candidate of [input.current, input.desktop, input.mobile]) {
    if (candidate?.startsWith("data:image/")) return candidate;
  }
  return null;
}

export async function canDecodeImageDataUrl(
  dataUrl: string | null | undefined,
): Promise<boolean> {
  if (!dataUrl?.startsWith("data:image/")) return false;
  try {
    await loadImage(dataUrl);
    return true;
  } catch {
    return false;
  }
}

type DesignExportInput = {
  filename: string;
  desktopPreviewUrl?: string | null;
  mobilePreviewUrl?: string | null;
  currentPreviewUrl?: string | null;
  html?: string | null;
  viewportWidth?: number;
  preferHtml?: boolean;
};

async function downloadDesignExport(
  input: DesignExportInput,
  kind: "png" | "pdf",
): Promise<"image" | "html"> {
  const imageUrl = pickPreviewImageUrl({
    current: input.currentPreviewUrl,
    desktop: input.desktopPreviewUrl,
    mobile: input.mobilePreviewUrl,
  });
  const html = input.html?.trim() || "";
  const extension = kind === "png" ? ".png" : ".pdf";
  const filename = input.filename.endsWith(extension)
    ? input.filename
    : `${input.filename}${extension}`;
  const width = input.viewportWidth ?? 1280;
  const errors: string[] = [];

  const tryHtml = async () => {
    if (!html) return false;
    if (kind === "png") {
      await downloadPngFromHtml(html, filename, width);
    } else {
      await downloadPdfFromHtml(html, filename, width);
    }
    return true;
  };

  const tryImage = async () => {
    if (!imageUrl) return false;
    if (kind === "png") {
      await downloadPngFromDataUrl(imageUrl, filename);
    } else {
      await downloadPdfFromImageDataUrl(imageUrl, filename);
    }
    return true;
  };

  const order: Array<"html" | "image"> = input.preferHtml
    ? ["html", "image"]
    : ["image", "html"];

  for (const mode of order) {
    try {
      if (mode === "html") {
        if (await tryHtml()) return "html";
      } else if (await tryImage()) {
        return "image";
      }
    } catch (err) {
      errors.push(err instanceof Error ? err.message : String(err));
    }
  }

  throw new Error(
    errors[0] ||
      `${kind.toUpperCase()} export needs a usable preview image or HTML prototype for this design.`,
  );
}

/** Always downloads a real .pdf file (HTML preferred when reviewing prototypes). */
export async function downloadDesignPdf(
  input: DesignExportInput,
): Promise<"image" | "html"> {
  return downloadDesignExport(input, "pdf");
}

/** Always downloads a real .png file (HTML preferred when reviewing prototypes). */
export async function downloadDesignPng(
  input: DesignExportInput,
): Promise<"image" | "html"> {
  return downloadDesignExport(input, "png");
}
