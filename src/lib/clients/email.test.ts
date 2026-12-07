import { describe, expect, it } from "vitest";
import { normalizeEmail, parseClientEmail } from "./email";

describe("client email normalisation", () => {
  it("trims and lowercases emails", () => {
    expect(normalizeEmail("  Ada@Example.COM ")).toBe("ada@example.com");
  });

  it("parses valid emails through zod", () => {
    expect(parseClientEmail("Boss@Agency.io")).toBe("boss@agency.io");
  });

  it("rejects invalid emails", () => {
    expect(() => parseClientEmail("not-an-email")).toThrow();
  });
});
