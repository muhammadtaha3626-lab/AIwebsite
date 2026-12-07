import { chromium } from "playwright";
import { mkdtemp, rm, writeFile, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const MAX_HTML_BYTES = 750_000;
const DEFAULT_TIMEOUT_MS = 20_000;

/**
 * Render a self-contained HTML prototype to desktop + mobile PNG data URLs.
 * Blocks navigations away from about:blank / data documents.
 */
export async function renderDesignPrototype(input) {
  const html = String(input.html || "");
  if (!html) throw new Error("html required");
  if (Buffer.byteLength(html, "utf8") > MAX_HTML_BYTES) {
    throw new Error("html exceeds size limit");
  }

  const timeoutMs = Number(input.timeoutMs || DEFAULT_TIMEOUT_MS);
  const dir = await mkdtemp(path.join(tmpdir(), "aiwp-design-"));
  const htmlPath = path.join(dir, "prototype.html");
  await writeFile(htmlPath, html, "utf8");

  const browser = await chromium.launch({
    headless: true,
    args: ["--disable-dev-shm-usage"],
  });

  try {
    const page = await browser.newPage();
    await page.route("**/*", async (route) => {
      const url = route.request().url();
      if (
        url.startsWith("file:") ||
        url.startsWith("data:") ||
        url === "about:blank"
      ) {
        return route.continue();
      }
      return route.abort();
    });

    await page.goto(`file://${htmlPath.replace(/\\/g, "/")}`, {
      waitUntil: "domcontentloaded",
      timeout: timeoutMs,
    });

    const viewports = [
      { name: "desktop", width: 1440, height: 900 },
      { name: "mobile", width: 390, height: 844 },
    ];

    const previews = {};
    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      const pngPath = path.join(dir, `${vp.name}.png`);
      await page.screenshot({ path: pngPath, fullPage: true });
      const bytes = await readFile(pngPath);
      previews[vp.name] = `data:image/png;base64,${bytes.toString("base64")}`;
    }

    return {
      status: "success",
      render_mode: "live",
      previews: [
        {
          page: "home",
          viewport: "desktop",
          width: 1440,
          mime_type: "image/png",
          data_url: previews.desktop,
        },
        {
          page: "home",
          viewport: "mobile",
          width: 390,
          mime_type: "image/png",
          data_url: previews.mobile,
        },
      ],
    };
  } finally {
    await browser.close().catch(() => undefined);
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}
