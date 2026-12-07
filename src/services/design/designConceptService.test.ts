import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";

/** Mirrors content-hash binding used by design concept decisions. */
function hashContent(parts: string[]): string {
  return createHash("sha256").update(parts.join("|")).digest("hex");
}

describe("design concept content hash", () => {
  it("binds transcript + version for approval integrity", () => {
    const a = hashContent(["transcript-1", "1", "excerpt"]);
    const b = hashContent(["transcript-1", "1", "excerpt"]);
    const c = hashContent(["transcript-1", "2", "excerpt"]);
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(a).toHaveLength(64);
  });

  it("rejects mismatched expected hash (decision gate)", () => {
    const stored = hashContent(["t", "1", "hello"]);
    const stale = hashContent(["t", "1", "old"]);
    expect(stored === stale).toBe(false);
  });
});
