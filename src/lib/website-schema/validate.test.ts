import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { validateWebsiteDocument } from "./validate";
import { hashWebsiteDocument } from "./contentHash";
import type { WebsiteDocument } from "./schema";

const fixturePath = join(
  process.cwd(),
  "packages/website-schema/fixtures/website-v1-minimal.json",
);

describe("website JSON 1.0.0 validation", () => {
  it("accepts the shared fixture used by all providers", () => {
    const raw = JSON.parse(readFileSync(fixturePath, "utf8"));
    const result = validateWebsiteDocument(raw);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.document.schemaVersion).toBe("1.0.0");
      expect(result.document.components.every((c) => c.id)).toBe(true);
      const hash = hashWebsiteDocument(result.document);
      expect(hash).toHaveLength(64);
      expect(hashWebsiteDocument(result.document)).toBe(hash);
    }
  });

  it("rejects forbidden html_embed / script components", () => {
    const raw = JSON.parse(readFileSync(fixturePath, "utf8")) as WebsiteDocument;
    const bad = {
      ...raw,
      components: [
        ...raw.components,
        {
          id: "cmp_evil",
          type: "html_embed",
          props: { html: "<script>alert(1)</script>" },
          styles: {},
          childrenIds: [],
        },
      ],
    };
    const result = validateWebsiteDocument(bad);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.unsupportedTypes).toContain("html_embed");
      expect(
        result.errors.some((e) => e.code === "FORBIDDEN_COMPONENT"),
      ).toBe(true);
    }
  });

  it("rejects unknown component types", () => {
    const raw = JSON.parse(readFileSync(fixturePath, "utf8"));
    const bad = {
      ...raw,
      components: [
        {
          id: "cmp_x",
          type: "magic_widget",
          props: {},
          styles: {},
          childrenIds: [],
        },
      ],
    };
    const result = validateWebsiteDocument(bad);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.unsupportedTypes).toContain("magic_widget");
    }
  });

  it("rejects executable props on components", () => {
    const raw = JSON.parse(readFileSync(fixturePath, "utf8"));
    const bad = {
      ...raw,
      components: [
        {
          id: "cmp_code",
          type: "text",
          props: { script: "alert(1)" },
          styles: {},
          childrenIds: [],
        },
      ],
      sections: [
        {
          id: "sec_hero",
          pageId: "page_home",
          type: "section",
          componentIds: ["cmp_code"],
          props: {},
          styles: {},
        },
      ],
    };
    const result = validateWebsiteDocument(bad);
    expect(result.ok).toBe(false);
  });
});
