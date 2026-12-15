const BLOCKED_HOST =
  /^(localhost|0\.0\.0\.0|metadata\.google\.internal)$|\.local$|\.internal$|\.localhost$/i;

function isPrivateIpv4(host: string): boolean {
  const parts = host.split(".").map((part) => Number(part));
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) {
    return false;
  }
  const [a, b] = parts;
  if (a === 10 || a === 127 || a === 0) return true;
  if (a === 169 && b === 254) return true;
  if (a === 192 && b === 168) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  return false;
}

function isPrivateIpv6(host: string): boolean {
  const value = host.toLowerCase();
  return (
    value === "::1" ||
    value.startsWith("fc") ||
    value.startsWith("fd") ||
    value.startsWith("fe80")
  );
}

/**
 * Remote assets must be public https URLs or bounded image data URLs.
 * Generated HTML is untrusted, so local, private, and non-image schemes are dropped.
 */
export function isSafeAssetUrl(url: string): boolean {
  if (!url || url.length > 2_000_000) return false;
  if (url.startsWith("data:image/")) {
    return /^data:image\/[a-z0-9.+-]+;base64,/i.test(url) && url.length <= 4_000_000;
  }
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:") return false;
  if (parsed.username || parsed.password) return false;
  const host = parsed.hostname.replace(/^\[|\]$/g, "");
  if (!host || BLOCKED_HOST.test(host)) return false;
  if (isPrivateIpv4(host) || isPrivateIpv6(host)) return false;
  return true;
}

export function looksLikeImageUrl(url: string): boolean {
  if (url.startsWith("data:image/")) return true;
  const path = url.split("?")[0]?.split("#")[0]?.toLowerCase() ?? "";
  if (/\.(css|js|mjs|map|html?|woff2?|ttf|otf|json)$/.test(path)) return false;
  return true;
}
