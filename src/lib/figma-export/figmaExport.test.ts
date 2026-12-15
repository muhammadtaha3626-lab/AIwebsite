import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { AppError } from "@/lib/errors";
import { isSafeAssetUrl } from "./assetUrl";
import { attachImageData, createPublicImageFetcher, sniffImageType } from "./images";
import { resolveImportName } from "./names";
import { buildExportPages } from "./pages";
import { sanitizeCss, sanitizeHtml } from "./sanitize";
import { authorizeExport, createExport, readExport } from "./service";
import {
  EXPORT_TOKEN_TTL_MS,
  assertExportSecret,
  signExportToken,
  verifyExportToken,
} from "./token";
import type { ConceptRecord } from "./types";
import { FIGMA_VIEWPORTS } from "./viewports";
import convert from "../../../figma-plugin/convert.js";

const { extractDesignTree, prepareSrcdoc, fontCandidates, isSafeAssetUrl: pluginSafeUrl } =
  convert as {
    extractDesignTree: (
      doc: Document,
      root: HTMLElement,
      options: { pageName: string; viewportWidth: number },
    ) => {
      type: string;
      name: string;
      width: number;
      children: Array<{
        type: string;
        name: string;
        text?: string;
        fontSize?: number;
        fontWeight?: number;
        background?: { r: number; g: number; b: number; a: number } | null;
        radius?: number | number[];
        imageHref?: string | null;
        layoutMode?: string;
        itemSpacing?: number;
        shadow?: { y: number; blur: number } | null;
        children?: Array<{ type: string; text?: string; fontSize?: number; fontWeight?: number }>;
      }>;
      warnings: string[];
    };
    prepareSrcdoc: (html: string, css: string, viewportWidth: number) => string;
    fontCandidates: (family: string, style: string) => Array<{ family: string; style: string }>;
    isSafeAssetUrl: (url: string) => boolean;
  };

const here = path.dirname(fileURLToPath(import.meta.url));
const SECRET = "test-export-secret-123";
const CONCEPT_ID = "11111111-1111-4111-8111-111111111111";
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

function concept(overrides: Partial<ConceptRecord> = {}): ConceptRecord {
  return {
    id: CONCEPT_ID,
    clientId: "22222222-2222-4222-8222-222222222222",
    projectId: "33333333-3333-4333-8333-333333333333",
    title: "Client Website",
    clientEmail: "client@example.com",
    prototypeHtml:
      "<!doctype html><html><head><style>h1{color:#111}</style></head><body><h1>Home</h1><script>alert(1)</script></body></html>",
    designSpec: null,
    ...overrides,
  };
}

function findNode(
  node: { type: string; name?: string; text?: string; children?: unknown[] },
  predicate: (node: { type: string; name?: string; text?: string }) => boolean,
): { type: string; name?: string; text?: string; fontSize?: number; fontWeight?: number; children?: unknown[] } | null {
  if (predicate(node)) return node as { type: string; name?: string; text?: string };
  const children = (node.children || []) as Array<{ type: string; name?: string; text?: string; children?: unknown[] }>;
  for (const child of children) {
    const found = findNode(child, predicate);
    if (found) return found;
  }
  return null;
}

describe("figma export safety", () => {
  it("strips scripts, event handlers, and javascript urls", () => {
    const html = sanitizeHtml(
      `<div onclick="alert(1)"><script>alert(1)</script><a href="javascript:alert(1)">Go</a></div>`,
    );
    expect(html).not.toContain("<script");
    expect(html).not.toContain("onclick");
    expect(html).not.toContain("javascript:");
    expect(sanitizeCss(`@import url("https://evil.test/x.css"); body{background:url(javascript:alert(1))}`)).not.toContain(
      "@import",
    );
  });

  it("blocks private and non-https asset urls", () => {
    expect(isSafeAssetUrl("https://cdn.example.com/a.png")).toBe(true);
    expect(isSafeAssetUrl("http://127.0.0.1/secret.png")).toBe(false);
    expect(isSafeAssetUrl("https://192.168.0.8/a.png")).toBe(false);
    expect(isSafeAssetUrl("file:///C:/secret.png")).toBe(false);
    expect(isSafeAssetUrl("javascript:alert(1)")).toBe(false);
    expect(pluginSafeUrl("http://localhost/a.png")).toBe(false);
  });

  it("does not follow a redirect onto a private host", async () => {
    const calls: string[] = [];
    const fetchImage = createPublicImageFetcher(async (url) => {
      calls.push(url);
      return new Response(null, {
        status: 302,
        headers: { location: "http://127.0.0.1/secret" },
      });
    });
    await expect(fetchImage("https://cdn.example.com/a.png")).resolves.toBeNull();
    expect(calls).toEqual(["https://cdn.example.com/a.png"]);
  });

  it("accepts a real png and rejects html disguised as an image", async () => {
    expect(sniffImageType(PNG)).toBe("image/png");
    const fetchImage = createPublicImageFetcher(async () => {
      return new Response(PNG, { status: 200, headers: { "content-type": "image/png" } });
    });
    const image = await fetchImage("https://cdn.example.com/a.png");
    expect(image?.contentType).toBe("image/png");
    expect(image?.base64).toBe(PNG.toString("base64"));

    const htmlFetcher = createPublicImageFetcher(async () => {
      return new Response("<html></html>", {
        status: 200,
        headers: { "content-type": "text/html" },
      });
    });
    await expect(htmlFetcher("https://cdn.example.com/a.png")).resolves.toBeNull();
  });

  it("rejects AVIF and WebP bytes because Figma import needs JPEG/PNG/GIF", () => {
    const avif = Buffer.from("xxxxftypavifxxxx", "ascii");
    const webp = Buffer.from("RIFF....WEBP....", "ascii");
    expect(sniffImageType(avif)).toBeNull();
    expect(sniffImageType(webp)).toBeNull();
  });

  it("refuses a short signing secret", () => {
    expect(() => assertExportSecret("short")).toThrow(AppError);
    expect(assertExportSecret(SECRET)).toBe(SECRET);
  });
});

describe("figma export pages", () => {
  it("exports one sanitized home page from prototype html", () => {
    const { pages, warnings } = buildExportPages({
      title: "Client Website",
      prototypeHtml: concept().prototypeHtml,
      designSpec: null,
    });
    expect(pages.map((page) => page.name)).toEqual(["Home"]);
    expect(pages[0].html).not.toContain("<script");
    expect(warnings.join(" ")).toMatch(/JavaScript was removed/i);
  });

  it("imports multiple documents and wordpress pages", () => {
    const { pages } = buildExportPages({
      title: "Client Website",
      prototypeHtml: `<!doctype html><html><head><title>Home</title><style>h1{}</style></head><body><h1>Home</h1></body></html>
<!doctype html><html><head><title>About</title></head><body><h1>About</h1></body></html>`,
      designSpec: {
        phase1: {
          production_css: "body{color:#111}",
          wordpress_package: {
            css: "body{color:#111}",
            files: [
              { name: "pricing.html", content: "<section><h1>Pricing</h1></section>" },
              { name: "contact.html", content: "<section><h1>Contact</h1></section>" },
            ],
          },
        },
      },
    });
    expect(pages.map((page) => page.name)).toEqual(["Home", "About", "Pricing", "Contact"]);
    const pricing = pages.find((page) => page.name === "Pricing");
    expect(pricing?.css).toContain("color:#111");
    expect(pricing?.html).toContain("Pricing");
  });

  it("splits hidden data-page sections into separate pages", () => {
    const { pages } = buildExportPages({
      title: "Taha Imports",
      prototypeHtml: `<!doctype html><html><head><style>.page{display:none}.page.active{display:block}h1{font-size:48px}</style></head><body>
        <header><a href="#home">Home</a></header>
        <section id="home" class="page active" data-page="home"><h1>Welcome</h1><section class="band"><p>Inner</p></section></section>
        <section id="page-about" class="page" data-page="about"><h1>About us</h1></section>
        <footer>End</footer>
      </body></html>`,
      designSpec: null,
    });
    expect(pages.map((page) => page.name)).toEqual(["Home", "About"]);
    expect(pages[0].html).toContain("Welcome");
    expect(pages[0].html).toContain("<style>");
    expect(pages[0].html).toContain("aiwp-figma-reveal");
    expect(pages[1].html).toContain("About us");
    expect(pages[1].html).toContain("class=\"page active is-active\"");
    expect(pages[1].html).toContain("<header>");
    expect(pages[1].html).not.toContain("Welcome");
  });

  it("keeps the body visible when header/footer sit outside a hidden .page", () => {
    const { pages } = buildExportPages({
      title: "Fresh Basket",
      prototypeHtml: `<!doctype html><html><head><style>
        .page{display:none!important}.page.active{display:block}
        header,footer{display:block}
      </style></head><body>
        <header>Fresh Basket Nav</header>
        <div class="page" id="home"><div class="hero"><h1>Your everyday groceries</h1></div><section>Categories</section></div>
        <div class="page" id="shop"><h1>Shop aisle</h1></div>
        <footer>Footer links</footer>
      </body></html>`,
      designSpec: null,
    });
    expect(pages.map((page) => page.name)).toEqual(["Home", "Shop"]);
    expect(pages[0].html).toContain("Your everyday groceries");
    expect(pages[0].html).toContain("Categories");
    expect(pages[0].html).toContain("Fresh Basket Nav");
    expect(pages[0].html).toContain("Footer links");
    expect(pages[0].html).toContain("aiwp-figma-reveal");
    expect(pages[0].html).toMatch(/class="[^"]*\bactive\b/);
    expect(pages[1].html).toContain("Shop aisle");
    expect(pages[1].html).not.toContain("Your everyday groceries");
  });

  it("reveals a single hidden home page when class comes before id and active is missing", () => {
    const { pages } = buildExportPages({
      title: "Fresh Basket",
      prototypeHtml: `<!doctype html><html><head><style>.page{display:none}.page.active{display:block}</style></head><body>
        <header>Nav</header>
        <section class="page" id="home"><h1>Hero body</h1></section>
        <footer>Foot</footer>
      </body></html>`,
      designSpec: null,
    });
    expect(pages).toHaveLength(1);
    expect(pages[0].html).toContain("Hero body");
    expect(pages[0].html).toMatch(/class="[^"]*\bactive\b/);
    expect(pages[0].html).toContain("display:block!important");
  });

  it("splits explicit figma page markers", () => {
    const { pages } = buildExportPages({
      title: "Client Website",
      prototypeHtml: `<!doctype html><html><body>
        <!-- figma-page: Home --><section><h1>Welcome</h1></section>
        <!-- figma-page: Services --><section><h1>Services</h1></section>
      </body></html>`,
      designSpec: null,
    });
    expect(pages.map((page) => page.name)).toEqual(["Home", "Services"]);
  });

  it("drops unsafe images and keeps public ones", () => {
    const { pages } = buildExportPages({
      title: "Client Website",
      prototypeHtml: `<!doctype html><html><body>
        <img src="https://cdn.example.com/a.png" />
        <img src="http://127.0.0.1/secret.png" />
        <img src="file:///C:/secret.png" />
      </body></html>`,
      designSpec: null,
    });
    expect(pages[0].assets.map((asset) => asset.url)).toEqual(["https://cdn.example.com/a.png"]);
  });

  it("skips an oversized page instead of truncating markup", () => {
    const huge = `<!doctype html><html><body>${"x".repeat(1_600_000)}</body></html>`;
    const { pages, warnings } = buildExportPages({
      title: "Big",
      prototypeHtml: huge,
      designSpec: null,
    });
    expect(pages).toHaveLength(0);
    expect(warnings.join(" ")).toMatch(/too large/i);
  });

  it("still returns a page for a large but allowed document", () => {
    const html = `<!doctype html><html><body>${"<section><h1>Section</h1></section>".repeat(2000)}</body></html>`;
    expect(html.length).toBeGreaterThan(50_000);
    const { pages } = buildExportPages({
      title: "Big",
      prototypeHtml: html,
      designSpec: null,
    });
    expect(pages).toHaveLength(1);
    expect(pages[0].html).toContain("Section");
  });
});

describe("figma export tokens and access", () => {
  it("rejects anonymous, missing, and unauthorized designs", () => {
    const row = concept();
    expect(() => authorizeExport({ userId: null, concept: row, allowed: true })).toThrow(
      expect.objectContaining({ code: "UNAUTHORIZED" }),
    );
    expect(() => authorizeExport({ userId: "user-1", concept: null, allowed: true })).toThrow(
      expect.objectContaining({ code: "NOT_FOUND" }),
    );
    expect(() => authorizeExport({ userId: "user-1", concept: row, allowed: false })).toThrow(
      expect.objectContaining({ code: "FORBIDDEN" }),
    );
  });

  it("creates a token without putting HTML in the dashboard response", () => {
    const created = createExport({
      concept: concept(),
      userId: "user-1",
      secret: SECRET,
      now: 1_000,
      appOrigin: "https://app.example",
    });
    expect(created.projectId).toBe("33333333-3333-4333-8333-333333333333");
    expect(created.projectName).toBe("Client Website");
    expect(created.pages).toEqual([{ id: "home", name: "Home" }]);
    expect(JSON.stringify(created)).not.toContain("<script");
    expect(JSON.stringify(created)).not.toContain("<h1>");
    expect(created.expiresAt).toBe(new Date(1_000 + EXPORT_TOKEN_TTL_MS).toISOString());
  });

  it("rejects tampered and expired tokens before loading a design", async () => {
    const token = signExportToken(
      { v: 1, conceptId: CONCEPT_ID, exp: 5_000, uid: "user-1" },
      SECRET,
    );
    let loads = 0;
    await expect(
      readExport({
        token: `${token}x`,
        secret: SECRET,
        now: 1_000,
        load: async () => {
          loads += 1;
          return concept();
        },
      }),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    expect(loads).toBe(0);

    await expect(
      readExport({
        token,
        secret: SECRET,
        now: 5_000,
        load: async () => concept(),
      }),
    ).rejects.toThrow(/expired/i);
    expect(verifyExportToken(token, SECRET, 1_000).conceptId).toBe(CONCEPT_ID);
  });

  it("loads a shared image once and embeds it into every page", async () => {
    const warnings: string[] = [];
    let fetches = 0;
    const pages = await attachImageData(
      [
        {
          id: "home",
          name: "Home",
          html: '<img src="https://cdn.example.com/shared.jpg" />',
          css: "",
          assets: [{ url: "https://cdn.example.com/shared.jpg", base64: null, contentType: null }],
        },
        {
          id: "shop",
          name: "Shop",
          html: '<img src="https://cdn.example.com/shared.jpg" />',
          css: "",
          assets: [{ url: "https://cdn.example.com/shared.jpg", base64: null, contentType: null }],
        },
      ],
      async () => {
        fetches += 1;
        return { base64: PNG.toString("base64"), contentType: "image/png" };
      },
      warnings,
    );
    expect(fetches).toBe(1);
    expect(pages[0].assets[0].base64).toBe(PNG.toString("base64"));
    expect(pages[1].assets[0].base64).toBe(PNG.toString("base64"));
    expect(pages[0].html).toContain("data:image/png;base64,");
    expect(pages[0].html).not.toContain("https://cdn.example.com/shared.jpg");
    expect(warnings).toEqual([]);
  });

  it("returns sanitized pages for a valid token and reports a missing image", async () => {
    const token = signExportToken(
      { v: 1, conceptId: CONCEPT_ID, exp: 50_000, uid: "user-1" },
      SECRET,
    );
    const fetched: string[] = [];
    const result = await readExport({
      token,
      secret: SECRET,
      now: 1_000,
      load: async () =>
        concept({
          prototypeHtml:
            '<!doctype html><html><body><img src="https://cdn.example.com/a.png" alt="Hero" /><script>alert(1)</script></body></html>',
        }),
      fetchImage: async (url) => {
        fetched.push(url);
        return null;
      },
    });
    expect(result.projectName).toBe("Client Website");
    expect(result.viewports.map((item) => item.width)).toEqual([1440, 768, 390]);
    expect(result.pages[0].html).not.toContain("<script");
    expect(result.pages[0].assets[0].base64).toBeNull();
    expect(fetched).toEqual(["https://cdn.example.com/a.png"]);
    expect(result.warnings.join(" ")).toMatch(/could not be loaded/i);
  });

  it("names a repeat import as a new version and can block it", () => {
    expect(resolveImportName(["Other"], "Client Website", false)).toEqual({
      ok: true,
      name: "Client Website",
    });
    expect(resolveImportName(["Client Website"], "Client Website", false).ok).toBe(false);
    expect(resolveImportName(["Client Website", "Client Website v2"], "Client Website", true)).toEqual({
      ok: true,
      name: "Client Website v3",
    });
  });
});

describe("html to figma tree", () => {
  it("writes the viewport into the rendered document and strips scripts", () => {
    const doc = prepareSrcdoc(
      `<p onclick="alert(1)">Hi</p><script>alert(1)</script>`,
      "body{margin:0}",
      390,
    );
    expect(doc).toContain("width=390");
    expect(doc).not.toContain("<script");
    expect(doc).not.toContain("onclick");
    expect(doc).toContain("aiwp-figma-reveal");
    expect(prepareSrcdoc("<p>Desktop</p>", "", 1440)).toContain("width=1440");
  });

  it("builds editable text, nested sections, colors, images, radius, and shadows", () => {
    document.body.innerHTML = `
      <section id="hero" style="background-color: rgb(10, 20, 30); width: 1440px; height: 400px;">
        <h1 style="font-size: 56px; font-weight: 700; width: 600px; height: 64px; color: rgb(255, 255, 255);">Build Your Future</h1>
      </section>
      <img alt="Hero photo" src="https://cdn.example.com/a.png" style="width: 200px; height: 100px;" />
      <a style="display:block;width:120px;height:40px;background-color:rgb(0,0,0);border-radius:8px;color:rgb(255,255,255)">Start</a>
      <div style="width:40px;height:40px;border-radius:20px;background-color:rgb(255,0,0)"></div>
      <div style="width:80px;height:40px;background-color:rgb(255,255,255);box-shadow:0px 4px 12px rgba(0,0,0,0.25)"></div>
      <img alt="Blocked" src="http://127.0.0.1/secret.png" style="width:10px;height:10px" />
    `;
    const tree = extractDesignTree(document, document.body, {
      pageName: "Home",
      viewportWidth: 1440,
    });
    expect(tree.name).toBe("Home");
    expect(tree.width).toBe(1440);
    const heading = findNode(tree, (node) => node.text === "Build Your Future");
    expect(heading?.type).toBe("TEXT");
    expect(heading?.fontSize).toBe(56);
    expect(heading?.fontWeight).toBe(700);
    const hero = tree.children.find((child) => child.name === "Hero");
    expect(hero?.type).toBe("FRAME");
    expect(hero?.background).toEqual({ r: 10 / 255, g: 20 / 255, b: 30 / 255, a: 1 });
    const image = tree.children.find((child) => child.name === "Hero photo");
    expect(image?.type).toBe("IMAGE");
    expect(image?.imageHref).toBe("https://cdn.example.com/a.png");
    const button = tree.children.find((child) => (child.children || []).some((childNode) => childNode.text === "Start"));
    expect(button?.radius).toBe(8);
    const circle = tree.children.find((child) => child.type === "ELLIPSE");
    expect(circle).toBeTruthy();
    const shadow = tree.children.find((child) => child.shadow);
    expect(shadow?.shadow).toMatchObject({ y: 4, blur: 12 });
    expect(tree.warnings.join(" ")).toMatch(/blocked/i);
    expect(JSON.stringify(tree)).not.toContain("127.0.0.1");
  });

  it("falls back to Inter when a font is missing and limits huge trees", () => {
    expect(fontCandidates("Nope", "Bold").map((font) => `${font.family} ${font.style}`)).toContain(
      "Inter Regular",
    );
    document.body.innerHTML = Array.from({ length: 800 }, () => `<p style="width:100px;height:20px">Hi</p>`).join("");
    const tree = extractDesignTree(document, document.body, {
      pageName: "Large",
      viewportWidth: 1440,
    });
    expect(tree.warnings.join(" ")).toMatch(/Layer limit reached/);
    expect(tree.children.length).toBeLessThanOrEqual(700);
  });

  it("keeps the plugin contract for viewports and native node types", () => {
    expect(FIGMA_VIEWPORTS).toEqual([
      { id: "desktop", label: "Desktop", width: 1440 },
      { id: "tablet", label: "Tablet", width: 768 },
      { id: "mobile", label: "Mobile", width: 390 },
    ]);
    const ui = readFileSync(path.join(here, "../../../figma-plugin/ui.js"), "utf8");
    expect(ui).toContain("1440");
    expect(ui).toContain("768");
    expect(ui).toContain("390");
    const code = readFileSync(path.join(here, "../../../figma-plugin/code.ts"), "utf8");
    for (const kind of ["FRAME", "TEXT", "RECTANGLE", "ELLIPSE", "IMAGE", "SVG"]) {
      expect(code).toContain(kind);
    }
    expect(code).not.toContain(".remove(");
  });
});
