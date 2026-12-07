import { describe, expect, it } from "vitest";
import { createGenerationBodySchema } from "./generationSchemas";

const base = {
  provider: "openai" as const,
  model: "gpt-test",
  requirementVersionId: "11111111-1111-4111-8111-111111111111",
  mode: "new_design" as const,
};

describe("createGenerationBodySchema provider selection", () => {
  it("defaults to single provider (no alternatives)", () => {
    const parsed = createGenerationBodySchema.parse(base);
    expect(parsed.requestAlternatives).toBe(false);
    expect(parsed.alternativeProviders).toEqual([]);
  });

  it("rejects alternativeProviders without explicit requestAlternatives", () => {
    expect(() =>
      createGenerationBodySchema.parse({
        ...base,
        alternativeProviders: [{ provider: "gemini", model: "g-test" }],
      }),
    ).toThrow(/requestAlternatives/);
  });

  it("requires explicit alternativeProviders when requestAlternatives is true", () => {
    expect(() =>
      createGenerationBodySchema.parse({
        ...base,
        requestAlternatives: true,
      }),
    ).toThrow(/alternativeProviders/);
  });

  it("accepts one explicit alternative", () => {
    const parsed = createGenerationBodySchema.parse({
      ...base,
      requestAlternatives: true,
      alternativeProviders: [{ provider: "anthropic", model: "claude-test" }],
    });
    expect(parsed.alternativeProviders).toHaveLength(1);
  });
});
