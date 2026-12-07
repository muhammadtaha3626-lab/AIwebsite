import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

const BLOCKED = new Set(["localhost", "metadata.google.internal", "metadata"]);

function isPrivateIp(ip) {
  if (ip.includes(".")) {
    const parts = ip.split(".").map(Number);
    if (parts.length !== 4 || parts.some(Number.isNaN)) return true;
    const [a, b] = parts;
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    return false;
  }
  const lower = ip.toLowerCase();
  return (
    lower === "::1" ||
    lower.startsWith("fc") ||
    lower.startsWith("fd") ||
    lower.startsWith("fe80")
  );
}

/** Reject untrusted URLs that would access internal network resources. */
export async function assertSafeExternalHttpUrl(raw) {
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("Invalid target URL");
  }
  if (!["http:", "https:"].includes(url.protocol)) {
    throw new Error("Only http(s) URLs allowed");
  }
  const hostname = url.hostname.toLowerCase();
  if (!hostname || BLOCKED.has(hostname)) throw new Error("Host not allowed");
  if (hostname.endsWith(".local") || hostname.endsWith(".internal")) {
    throw new Error("Internal hostname not allowed");
  }
  if (isIP(hostname)) {
    if (isPrivateIp(hostname)) throw new Error("Private IP not allowed");
    return url.href;
  }
  const records = await lookup(hostname, { all: true });
  for (const r of records) {
    if (isPrivateIp(r.address)) {
      throw new Error("Target resolves to private/internal address");
    }
  }
  return url.href;
}
