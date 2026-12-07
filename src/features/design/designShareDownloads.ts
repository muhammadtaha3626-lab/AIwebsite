/** Client-side helpers to share design previews with clients (PNG / PDF). */

import html2canvas from "html2canvas";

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
