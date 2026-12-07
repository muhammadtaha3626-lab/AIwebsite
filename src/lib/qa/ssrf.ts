import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { AppError } from "@/lib/errors";

/**
 * SSRF protection: block arbitrary untrusted URLs from reaching internal networks.
 * QA and publish verification may only target http(s) hosts that resolve to public addresses
 * (or explicitly allowed hostnames for staging).
 */

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "metadata.google.internal",
  "metadata",
]);

function isPrivateIp(ip: string): boolean {
  const v4 = ip.includes(".");
  if (v4) {
    const parts = ip.split(".").map((p) => Number(p));
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts as [number, number, number, number];
    if (a === 10) return true;
    if (a === 127) return true;
    if (a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    return false;
  }
  // IPv6 local / unique local / link-local
  const lower = ip.toLowerCase();
  return (
    lower === "::1" ||
    lower.startsWith("fc") ||
    lower.startsWith("fd") ||
    lower.startsWith("fe80")
  );
}

export type SafeUrlResult = {
  href: string;
  hostname: string;
  resolvedAddresses: string[];
};

/**
 * Validate and resolve a target URL for QA / post-publish verification.
 * Throws AppError when the URL is unsafe.
 */
export async function assertSafeExternalHttpUrl(
  raw: string,
  options?: { allowedHostSuffixes?: string[] },
): Promise<SafeUrlResult> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new AppError("BAD_REQUEST", "Invalid target URL.");
  }

  if (!["http:", "https:"].includes(url.protocol)) {
    throw new AppError("BAD_REQUEST", "Only http(s) URLs are allowed for QA.");
  }

  const hostname = url.hostname.toLowerCase();
  if (!hostname || BLOCKED_HOSTNAMES.has(hostname)) {
    throw new AppError("FORBIDDEN", "Target host is not allowed.");
  }

  if (hostname.endsWith(".local") || hostname.endsWith(".internal")) {
    throw new AppError("FORBIDDEN", "Internal hostnames are not allowed.");
  }

  const suffixes = options?.allowedHostSuffixes ?? [];
  const suffixOk =
    suffixes.length === 0 ||
    suffixes.some(
      (s) => hostname === s.toLowerCase() || hostname.endsWith(`.${s.toLowerCase()}`),
    );

  // Literal IP in URL
  if (isIP(hostname)) {
    if (isPrivateIp(hostname)) {
      throw new AppError(
        "FORBIDDEN",
        "Private network addresses are not allowed for QA targets.",
      );
    }
    if (!suffixOk && suffixes.length > 0) {
      throw new AppError("FORBIDDEN", "Host is not in the allowlist.");
    }
    return { href: url.href, hostname, resolvedAddresses: [hostname] };
  }

  let addresses: string[];
  try {
    const records = await lookup(hostname, { all: true });
    addresses = records.map((r) => r.address);
  } catch {
    throw new AppError("BAD_REQUEST", "Unable to resolve target hostname.");
  }

  if (!addresses.length) {
    throw new AppError("BAD_REQUEST", "Target hostname resolved to no addresses.");
  }

  for (const addr of addresses) {
    if (isPrivateIp(addr)) {
      throw new AppError(
        "FORBIDDEN",
        "Target resolves to a private/internal network address.",
      );
    }
  }

  if (suffixes.length > 0 && !suffixOk) {
    throw new AppError("FORBIDDEN", "Host is not in the allowlist.");
  }

  return { href: url.href, hostname, resolvedAddresses: addresses };
}

/** Sync heuristic used in unit tests without DNS. */
export function looksLikeBlockedUrl(raw: string): boolean {
  try {
    const url = new URL(raw);
    if (!["http:", "https:"].includes(url.protocol)) return true;
    const host = url.hostname.toLowerCase();
    if (BLOCKED_HOSTNAMES.has(host)) return true;
    if (host.endsWith(".local") || host.endsWith(".internal")) return true;
    if (isIP(host) && isPrivateIp(host)) return true;
    if (
      host === "127.0.0.1" ||
      host.startsWith("10.") ||
      host.startsWith("192.168.") ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return true;
    }
    return false;
  } catch {
    return true;
  }
}
