import { z } from "zod";
import { jsonError, jsonOk } from "@/lib/api/response";
import { AppError } from "@/lib/errors";
import {
  SIGNATURE_HEADER,
  TIMESTAMP_HEADER,
  assertFreshTimestamp,
  verifySignature,
} from "@/lib/n8n/signing";
import { htmlToElementor } from "@/lib/wordpress/htmlToElementor";

/**
 * n8n → WordPress inject.
 * Prefers AIWP Elementor endpoint; falls back to writing Elementor meta via
 * wp/v2/pages so "Edit with Elementor" works without breaking iframe publish.
 */
const bodySchema = z.object({
  title: z.string().min(1).max(200),
  content: z.string().min(1).optional(),
  prototypeHtml: z.string().min(1).optional(),
  slug: z.string().min(1).max(120).optional(),
  status: z.enum(["publish", "draft", "private", "pending"]).optional(),
  template: z.string().min(1).max(120).optional(),
  wordpressBaseUrl: z.string().url().optional(),
  wordpressUsername: z.string().min(1).optional(),
  wordpressAppPassword: z.string().min(1).optional(),
  pageId: z.union([z.number(), z.string()]).optional(),
});

function env(name: string): string {
  return String(process.env[name] || "").trim();
}

function basicAuthHeader(user: string, pass: string): string {
  return `Basic ${Buffer.from(`${user}:${pass}`, "utf8").toString("base64")}`;
}

function verifyInbound(rawBody: string, request: Request): void {
  const secret = env("N8N_WEBHOOK_HMAC_SECRET");
  if (!secret) {
    throw new AppError("NOT_CONFIGURED", "N8N_WEBHOOK_HMAC_SECRET missing.");
  }
  const signature = request.headers.get(SIGNATURE_HEADER);
  const timestamp = request.headers.get(TIMESTAMP_HEADER);
  if (!signature || !timestamp) {
    throw new AppError("UNAUTHORIZED", "Missing signature or timestamp.");
  }
  assertFreshTimestamp(timestamp);
  const candidates = [rawBody];
  try {
    candidates.push(JSON.stringify(JSON.parse(rawBody)));
  } catch {
    /* not JSON */
  }
  const ok = candidates.some((body) =>
    verifySignature({ secret, timestamp, rawBody: body, signature }),
  );
  if (!ok) {
    throw new AppError("UNAUTHORIZED", "Invalid webhook signature.");
  }
}

function ensureFullDocument(html: string, pageTitle: string): string {
  const raw = String(html || "").trim();
  if (!raw) {
    throw new AppError("BAD_REQUEST", "prototypeHtml/content required.");
  }
  if (/<html[\s>]/i.test(raw)) return raw;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"/><title>${pageTitle.replace(/</g, "")}</title></head><body>${raw}</body></html>`;
}

async function applyViaElementorMeta(input: {
  baseUrl: string;
  auth: string;
  title: string;
  prototypeHtml: string;
  pageId: number;
  slug: string;
  status: string;
  template?: string;
}): Promise<Record<string, unknown>> {
  const converted = htmlToElementor(input.prototypeHtml, input.title);
  const payload: Record<string, unknown> = {
    title: input.title,
    status: input.status,
    content: "",
    meta: {
      _elementor_edit_mode: "builder",
      _elementor_template_type: "wp-page",
      _elementor_data: JSON.stringify(converted.elements),
      _elementor_page_settings: {},
    },
  };
  if (input.slug) payload.slug = input.slug;
  if (input.template) payload.template = input.template;

  const url =
    input.pageId > 0
      ? `${input.baseUrl}/wp-json/wp/v2/pages/${input.pageId}`
      : `${input.baseUrl}/wp-json/wp/v2/pages`;

  const wpRes = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: input.auth,
      "content-type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify(payload),
  });
  const text = await wpRes.text();
  let page: Record<string, unknown> = {};
  try {
    page = JSON.parse(text) as Record<string, unknown>;
  } catch {
    page = { raw: text.slice(0, 500) };
  }
  if (!wpRes.ok || !page.id) {
    throw new AppError(
      "INTERNAL",
      `WordPress Elementor meta apply HTTP ${wpRes.status}: ${text.slice(0, 400)}`,
      { status: 502 },
    );
  }
  const id = Number(page.id);
  return {
    ok: true,
    pageId: id,
    link: page.link,
    editLink: `${input.baseUrl}/wp-admin/post.php?post=${id}&action=edit`,
    elementorEdit: `${input.baseUrl}/wp-admin/post.php?post=${id}&action=elementor`,
    mode: converted.mode,
    sections: converted.sections,
  };
}

export async function POST(request: Request) {
  try {
    const rawBody = await request.text();
    verifyInbound(rawBody, request);
    const parsed = bodySchema.parse(JSON.parse(rawBody));

    const baseUrl = (
      parsed.wordpressBaseUrl ||
      env("WORDPRESS_BASE_URL") ||
      env("WP_BASE_URL") ||
      "http://localhost/aiwebsite"
    ).replace(/\/$/, "");

    const username =
      parsed.wordpressUsername ||
      env("WORDPRESS_USERNAME") ||
      env("WP_USERNAME");
    const appPassword = (
      parsed.wordpressAppPassword ||
      env("WORDPRESS_APPLICATION_PASSWORD") ||
      env("WORDPRESS_APP_PASSWORD") ||
      env("WP_APPLICATION_PASSWORD") ||
      env("WP_APP_PASSWORD") ||
      ""
    ).replace(/\s+/g, "");

    if (!username || !appPassword) {
      throw new AppError(
        "NOT_CONFIGURED",
        "WordPress username/app password not configured.",
      );
    }

    const titleRaw = parsed.title;
    const title =
      typeof titleRaw === "string" && !/object Object/i.test(titleRaw)
        ? titleRaw
        : "Website Design";

    const prototypeHtml = ensureFullDocument(
      String(parsed.prototypeHtml || parsed.content || "").trim(),
      title,
    );

    const pageIdRaw = parsed.pageId ? Number(parsed.pageId) : 0;
    const pageId =
      pageIdRaw && Number.isFinite(pageIdRaw) && pageIdRaw > 0 ? pageIdRaw : 0;
    const slug = String(parsed.slug || "")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 120);
    const status = parsed.status || "publish";
    const auth = basicAuthHeader(username, appPassword);

    const wpRes = await fetch(`${baseUrl}/wp-json/aiwp/v1/apply-elementor-design`, {
      method: "POST",
      headers: {
        Authorization: auth,
        "content-type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        pageId: pageId || undefined,
        slug: slug || undefined,
        title,
        prototypeHtml,
        status,
        template: parsed.template,
      }),
    });

    const text = await wpRes.text();
    let page: Record<string, unknown> = {};
    try {
      page = JSON.parse(text) as Record<string, unknown>;
    } catch {
      page = { raw: text.slice(0, 500) };
    }

    if (wpRes.ok && page.ok) {
      return jsonOk({
        ok: true,
        pageId: page.pageId,
        link: page.link,
        editLink: page.editLink,
        elementorEdit: page.elementorEdit,
        status,
        baseUrl,
        mode: page.mode || "elementor-section-html-widgets",
        sections: page.sections,
      });
    }

    // Fallback: Elementor Free exposes _elementor_* meta on wp/v2/pages.
    // Keeps inject working when the AIWP WP plugin/snippet route is absent.
    if (wpRes.status === 404 || wpRes.status === 503) {
      const applied = await applyViaElementorMeta({
        baseUrl,
        auth,
        title,
        prototypeHtml,
        pageId,
        slug,
        status,
        template: parsed.template,
      });
      return jsonOk({
        ...applied,
        status,
        baseUrl,
        via: "elementor-meta-fallback",
      });
    }

    throw new AppError(
      "INTERNAL",
      `WordPress Elementor apply HTTP ${wpRes.status}: ${text.slice(0, 400)}`,
      { status: 502 },
    );
  } catch (error) {
    return jsonError(error);
  }
}

export async function GET() {
  return jsonOk({
    service: "wordpress-inject-page",
    note: "POST signed approved HTML → Elementor canvas sections (layout-preserving edits).",
    headers: [SIGNATURE_HEADER, TIMESTAMP_HEADER],
  });
}
