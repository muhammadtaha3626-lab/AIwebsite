import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  collectComponentIds,
  validatePocWebsite,
} from "./validatePocWebsite";

const fixturePath = path.resolve(
  process.cwd(),
  "packages/website-schema/fixtures/poc-minimal.json",
);

describe("validatePocWebsite", () => {
  it("accepts the PoC fixture", () => {
    const raw = JSON.parse(readFileSync(fixturePath, "utf8"));
    const doc = validatePocWebsite(raw);
    expect(doc.schemaVersion).toBe("0.1.0-poc");
    expect(doc.site.pages[0]?.root.type).toBe("container");
    expect(collectComponentIds(doc)).toEqual([
      "cmp_root",
      "cmp_heading_main",
      "cmp_text_intro",
      "cmp_image_hero",
      "cmp_button_cta",
    ]);
  });

  it("rejects unknown component types", () => {
    expect(() =>
      validatePocWebsite({
        schemaVersion: "0.1.0-poc",
        site: {
          id: "x",
          name: "x",
          pages: [
            {
              id: "p",
              title: "t",
              slug: "s",
              root: { id: "r", type: "hero" },
            },
          ],
        },
      }),
    ).toThrow();
  });
});
