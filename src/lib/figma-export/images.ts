import { isSafeAssetUrl } from "./assetUrl";
import type { ExportPage } from "./types";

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
  if (buf.length > 12 && buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP") {
    return "image/webp";
  }
  if (buf.length > 16 && buf.subarray(4, 8).toString("ascii") === "ftyp") {
    const brand = buf.subarray(8, 32).toString("ascii");
    if (brand.includes("avif") || brand.includes("avis")) return "image/avif";
  }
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

/** Fetch a public image. Redirect targets are checked again so a public URL cannot pivot to a private host. */
export function createPublicImageFetcher(fetchImpl: FetchLike = fetch): (url: string) => Promise<FetchedImage | null> {
  return async function fetchPublicImage(url: string): Promise<FetchedImage | null> {
    let current = url;
    for (let hop = 0; hop < 3; hop++) {
      if (!isSafeAssetUrl(current) || current.startsWith("data:")) return null;
      const response = await fetchImpl(current, {
        redirect: "manual",
        signal: AbortSignal.timeout(12000),
        headers: {
          Accept: "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
          "User-Agent":
            "Mozilla/5.0 (compatible; AIWebsiteFigmaExport/1.0; +https://aiwebsite-jet.vercel.app)",
        },
      });
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location");
        if (!location) return null;
        current = new URL(location, current).toString();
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

  const cache = new Map<string, FetchedImage | null>();
  let count = 0;
  let bytes = 0;
  let truncated = false;

  for (const url of uniqueUrls) {
    if (count >= MAX_IMAGES || bytes >= MAX_TOTAL_BYTES) {
      if (!truncated) {
        warnings.push("Some images were skipped because the export is large.");
        truncated = true;
      }
      cache.set(url, null);
      continue;
    }

    let got: FetchedImage | null = null;
    if (url.startsWith("data:image/")) {
      got = dataImage(url);
      if (!got) warnings.push(`Image could not be loaded: ${url.slice(0, 80)}`);
    } else {
      try {
        got = await fetchImage(url);
      } catch {
        got = null;
      }
      if (!got) warnings.push(`Image could not be loaded: ${url}`);
    }

    cache.set(url, got);
    if (got) {
      count += 1;
      bytes += got.base64.length;
    }
  }

  return pages.map((page) => ({
    ...page,
    assets: page.assets.map((asset) => {
      const got = cache.get(asset.url) ?? null;
      if (!got) return { url: asset.url, base64: null, contentType: null };
      return { url: asset.url, base64: got.base64, contentType: got.contentType };
    }),
  }));
}
