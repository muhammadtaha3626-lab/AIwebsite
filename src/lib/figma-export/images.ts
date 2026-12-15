import { isSafeAssetUrl } from "./assetUrl";
import type { ExportAsset, ExportPage } from "./types";

const MAX_BYTES = 2_500_000;
const MAX_IMAGES = 80;
const MAX_TOTAL_BYTES = 25_000_000;

export type FetchedImage = { base64: string; contentType: string };

export function sniffImageType(buf: Buffer): string | null {
  if (buf.length > 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return "image/png";
  }
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  const head = buf.subarray(0, 6).toString("ascii");
  if (head === "GIF87a" || head === "GIF89a") return "image/gif";
  // Skip WebP/AVIF: some Figma builds paint WebP inconsistently, and AVIF never works.
  return null;
}

function dataImage(url: string): FetchedImage | null {
  const match = url.match(/^data:(image\/[a-z0-9.+-]+);base64,([a-z0-9+/=\s]+)$/i);
  if (!match) return null;
  const base64 = match[2].replace(/\s/g, "");
  if (base64.length > 3_400_000) return null;
  const buf = Buffer.from(base64, "base64");
  const contentType = sniffImageType(buf);
  if (!contentType) return null;
  return { base64, contentType };
}

type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

function figmaSafeImageUrl(url: string): string {
  try {
    const parsed = new URL(url);
    if (parsed.hostname === "unsplash.com" || parsed.hostname.endsWith(".unsplash.com")) {
      parsed.searchParams.set("fm", "jpg");
      parsed.searchParams.delete("format");
      return parsed.toString();
    }
  } catch {
    return url;
  }
  return url;
}

/** Fetch a public image. Redirect targets are checked again so a public URL cannot pivot to a private host. */
export function createPublicImageFetcher(fetchImpl: FetchLike = fetch): (url: string) => Promise<FetchedImage | null> {
  return async function fetchPublicImage(url: string): Promise<FetchedImage | null> {
    let current = figmaSafeImageUrl(url);
    for (let hop = 0; hop < 3; hop++) {
      if (!isSafeAssetUrl(current) || current.startsWith("data:")) return null;
      const response = await fetchImpl(current, {
        redirect: "manual",
        signal: AbortSignal.timeout(8000),
        headers: {
          // JPEG/PNG/GIF only. Unsplash/Pexels otherwise return AVIF/WebP that Figma drops.
          Accept: "image/jpeg,image/png,image/gif",
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
          Referer: "https://aiwebsite-jet.vercel.app/",
        },
      });
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location");
        if (!location) return null;
        current = figmaSafeImageUrl(new URL(location, current).toString());
        continue;
      }
      if (!response.ok) return null;
      const length = Number(response.headers.get("content-length") || "0");
      if (length > MAX_BYTES) return null;
      const buf = Buffer.from(await response.arrayBuffer());
      if (!buf.length || buf.length > MAX_BYTES) return null;
      const contentType = sniffImageType(buf);
      if (!contentType) return null;
      return { base64: buf.toString("base64"), contentType };
    }
    return null;
  };
}

export function embedAssets(html: string, assets: ExportAsset[]): string {
  let next = String(html || "");
  const ready = assets
    .filter((asset) => asset?.url && asset.base64)
    .slice()
    .sort((a, b) => b.url.length - a.url.length);
  for (const asset of ready) {
    const mime =
      asset.contentType && asset.contentType.startsWith("image/")
        ? asset.contentType
        : "image/jpeg";
    next = next.split(asset.url).join(`data:${mime};base64,${asset.base64}`);
  }
  return next;
}

async function mapPool<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let index = 0;
  async function run() {
    while (index < items.length) {
      const current = index;
      index += 1;
      results[current] = await worker(items[current]);
    }
  }
  const runners = Array.from({ length: Math.min(limit, items.length) }, () => run());
  await Promise.all(runners);
  return results;
}

/**
 * Attach image bytes once per unique URL so shared photos across pages
 * do not burn the export budget five times.
 */
export async function attachImageData(
  pages: ExportPage[],
  fetchImage: (url: string) => Promise<FetchedImage | null>,
  warnings: string[],
): Promise<ExportPage[]> {
  const uniqueUrls: string[] = [];
  const seen = new Set<string>();
  for (const page of pages) {
    for (const asset of page.assets) {
      if (!asset?.url || seen.has(asset.url)) continue;
      seen.add(asset.url);
      uniqueUrls.push(asset.url);
    }
  }

  const fetched = await mapPool(uniqueUrls, 6, async (url) => {
    if (url.startsWith("data:image/")) {
      const got = dataImage(url);
      if (!got) warnings.push(`Image could not be loaded: ${url.slice(0, 80)}`);
      return [url, got] as const;
    }
    try {
      const got = await fetchImage(url);
      if (!got) warnings.push(`Image could not be loaded: ${url}`);
      return [url, got] as const;
    } catch {
      warnings.push(`Image could not be loaded: ${url}`);
      return [url, null] as const;
    }
  });

  const cache = new Map<string, FetchedImage | null>();
  let count = 0;
  let bytes = 0;
  let truncated = false;
  for (const [url, got] of fetched) {
    if (!got) {
      cache.set(url, null);
      continue;
    }
    if (count >= MAX_IMAGES || bytes + got.base64.length > MAX_TOTAL_BYTES) {
      if (!truncated) {
        warnings.push("Some images were skipped because the export is large.");
        truncated = true;
      }
      cache.set(url, null);
      continue;
    }
    cache.set(url, got);
    count += 1;
    bytes += got.base64.length;
  }

  return pages.map((page) => {
    const assets = page.assets.map((asset) => {
      const got = cache.get(asset.url) ?? null;
      if (!got) return { url: asset.url, base64: null, contentType: null };
      return { url: asset.url, base64: got.base64, contentType: got.contentType };
    });
    return {
      ...page,
      assets,
      html: embedAssets(page.html, assets),
      css: embedAssets(page.css, assets),
    };
  });
}
