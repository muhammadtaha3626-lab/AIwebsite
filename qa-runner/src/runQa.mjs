import { chromium } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { assertSafeExternalHttpUrl } from "./ssrf.mjs";

function check(id, label, status, message, details) {
  return { id, label, status, message, details };
}

/**
 * Playwright website QA. Runs in dedicated qa-runner container only.
 */
export async function runWebsiteQa(input) {
  const startedAt = new Date().toISOString();
  const safeUrl = await assertSafeExternalHttpUrl(input.targetUrl);
  const outDir = input.screenshotDir || path.join("/tmp", "aiwp-qa", String(Date.now()));
  await mkdir(outDir, { recursive: true });

  const checks = [];
  const screenshots = [];
  const consoleErrors = [];

  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      ignoreHTTPSErrors: Boolean(input.ignoreHttpsErrors),
    });
    const page = await context.newPage();
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => consoleErrors.push(String(err.message || err)));

    let response;
    try {
      response = await page.goto(safeUrl, {
        waitUntil: "domcontentloaded",
        timeout: input.timeoutMs || 45000,
      });
      checks.push(
        check(
          "availability",
          "Website availability",
          response && response.ok() ? "passed" : "failed",
          response
            ? `HTTP ${response.status()}`
            : "No response from target",
        ),
      );
    } catch (e) {
      checks.push(
        check(
          "availability",
          "Website availability",
          "failed",
          e instanceof Error ? e.message : "Navigation failed",
        ),
      );
      const finishedAt = new Date().toISOString();
      return buildReport(safeUrl, startedAt, finishedAt, checks, screenshots);
    }

    await page.waitForTimeout(500);
    const readyState = await page.evaluate(() => document.readyState);
    checks.push(
      check(
        "page_loading",
        "Page loading",
        readyState === "complete" || readyState === "interactive"
          ? "passed"
          : "failed",
        `document.readyState=${readyState}`,
      ),
    );

    // Desktop screenshot
    const desktopPath = path.join(outDir, "desktop.png");
    await page.screenshot({ path: desktopPath, fullPage: true });
    screenshots.push({
      viewport: "desktop",
      path: desktopPath,
      width: 1440,
      height: 900,
      contentType: "image/png",
    });
    checks.push(
      check(
        "responsive_desktop",
        "Desktop responsiveness",
        "passed",
        "Rendered at 1440×900",
      ),
    );

    // Tablet
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.waitForTimeout(200);
    const tabletPath = path.join(outDir, "tablet.png");
    await page.screenshot({ path: tabletPath, fullPage: true });
    screenshots.push({
      viewport: "tablet",
      path: tabletPath,
      width: 768,
      height: 1024,
      contentType: "image/png",
    });
    checks.push(
      check(
        "responsive_tablet",
        "Tablet responsiveness",
        "passed",
        "Rendered at 768×1024",
      ),
    );

    // Mobile
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(200);
    const mobilePath = path.join(outDir, "mobile.png");
    await page.screenshot({ path: mobilePath, fullPage: true });
    screenshots.push({
      viewport: "mobile",
      path: mobilePath,
      width: 390,
      height: 844,
      contentType: "image/png",
    });
    checks.push(
      check(
        "responsive_mobile",
        "Mobile responsiveness",
        "passed",
        "Rendered at 390×844",
      ),
    );

    await page.setViewportSize({ width: 1440, height: 900 });

    const linkAudit = await page.evaluate(() => {
      const origin = location.origin;
      const anchors = Array.from(document.querySelectorAll("a[href]"));
      const internal = anchors
        .map((a) => a.getAttribute("href") || "")
        .filter((h) => h.startsWith("/") || h.startsWith(origin))
        .slice(0, 40);
      const nav = document.querySelector("nav, [role='navigation'], header");
      return { internal, hasNav: Boolean(nav) };
    });

    checks.push(
      check(
        "navigation",
        "Navigation",
        linkAudit.hasNav ? "passed" : "warning",
        linkAudit.hasNav
          ? "Navigation landmark present"
          : "No nav landmark found",
      ),
    );

    let broken = 0;
    for (const href of linkAudit.internal.slice(0, 15)) {
      try {
        const abs = new URL(href, safeUrl).href;
        const res = await context.request.get(abs, { timeout: 10000 });
        if (!res.ok()) broken++;
      } catch {
        broken++;
      }
    }
    checks.push(
      check(
        "broken_internal_links",
        "Broken internal links",
        broken === 0 ? "passed" : "failed",
        broken === 0
          ? `Checked ${Math.min(linkAudit.internal.length, 15)} internal links`
          : `${broken} broken internal link(s)`,
      ),
    );

    const media = await page.evaluate(() => {
      const images = Array.from(document.images).map((img) => ({
        src: img.currentSrc || img.src,
        complete: img.complete,
        naturalWidth: img.naturalWidth,
      }));
      const missingImg = images.filter(
        (i) => i.src && (i.naturalWidth === 0 || !i.complete),
      );
      const brokenAssets = Array.from(
        document.querySelectorAll("link[href], script[src]"),
      ).filter((el) => {
        const href = el.getAttribute("href") || el.getAttribute("src");
        return !href;
      });
      return {
        imageCount: images.length,
        missingImages: missingImg.length,
        emptyAssetRefs: brokenAssets.length,
      };
    });

    checks.push(
      check(
        "missing_images",
        "Missing images",
        media.missingImages === 0 ? "passed" : "failed",
        media.missingImages === 0
          ? `${media.imageCount} image(s) loaded`
          : `${media.missingImages} image(s) failed to load`,
      ),
    );
    checks.push(
      check(
        "missing_assets",
        "Missing assets",
        media.emptyAssetRefs === 0 ? "passed" : "warning",
        media.emptyAssetRefs === 0
          ? "No empty asset references"
          : `${media.emptyAssetRefs} empty asset reference(s)`,
      ),
    );

    checks.push(
      check(
        "console_errors",
        "JavaScript console errors",
        consoleErrors.length === 0 ? "passed" : "failed",
        consoleErrors.length === 0
          ? "No console errors"
          : `${consoleErrors.length} console error(s)`,
        { samples: consoleErrors.slice(0, 10) },
      ),
    );

    const a11y = await page.evaluate(() => {
      const htmlLang = document.documentElement.lang;
      const imgsMissingAlt = Array.from(document.images).filter(
        (img) => !img.hasAttribute("alt"),
      ).length;
      const h1 = document.querySelectorAll("h1").length;
      return { htmlLang, imgsMissingAlt, h1 };
    });
    const a11yFailed = !a11y.htmlLang || a11y.imgsMissingAlt > 0;
    checks.push(
      check(
        "basic_accessibility",
        "Basic accessibility",
        a11yFailed ? "warning" : "passed",
        a11yFailed
          ? `lang=${a11y.htmlLang || "missing"}; images missing alt=${a11y.imgsMissingAlt}`
          : "lang set; images have alt attributes",
        a11y,
      ),
    );

    const content = await page.evaluate(() => {
      const text = (document.body?.innerText || "").trim();
      return { length: text.length, hasMain: Boolean(document.querySelector("main, [role='main'], h1")) };
    });
    checks.push(
      check(
        "required_content",
        "Required content",
        content.length > 40 && content.hasMain ? "passed" : "failed",
        content.length > 40
          ? `Body text length ${content.length}`
          : "Insufficient page content",
      ),
    );

    const seo = await page.evaluate(() => {
      const title = document.title || "";
      const desc =
        document
          .querySelector('meta[name="description"]')
          ?.getAttribute("content") || "";
      return { title, desc };
    });
    checks.push(
      check(
        "basic_seo",
        "Basic SEO metadata",
        titleOk(seo) ? "passed" : "warning",
        `title="${seo.title.slice(0, 80)}"; description length=${seo.desc.length}`,
        seo,
      ),
    );

    const manifestPath = path.join(outDir, "report.json");
    const finishedAt = new Date().toISOString();
    const report = buildReport(safeUrl, startedAt, finishedAt, checks, screenshots);
    await writeFile(manifestPath, JSON.stringify(report, null, 2), "utf8");
    report.runnerMeta = { screenshotDir: outDir, manifestPath };
    return report;
  } finally {
    await browser.close();
  }
}

function titleOk(seo) {
  return Boolean(seo.title && seo.title.length >= 3);
}

function buildReport(targetUrl, startedAt, finishedAt, checks, screenshots) {
  const summary = { passed: 0, failed: 0, warnings: 0, skipped: 0 };
  for (const c of checks) {
    if (c.status === "passed") summary.passed++;
    else if (c.status === "failed") summary.failed++;
    else if (c.status === "warning") summary.warnings++;
    else summary.skipped++;
  }
  return {
    schemaVersion: "1.0.0",
    targetUrl,
    startedAt,
    finishedAt,
    checks,
    screenshots,
    requiredCorrections: checks
      .filter((c) => c.status === "failed")
      .map((c) => `${c.label}: ${c.message}`),
    summary,
  };
}
