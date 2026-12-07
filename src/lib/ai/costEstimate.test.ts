import { describe, expect, it } from "vitest";
import { estimateGenerationCost, normaliseProviderUsage } from "./costEstimate";

describe("provider usage normalisation", () => {
  it("maps OpenAI usage fields", () => {
    const usage = normaliseProviderUsage("openai", {
      prompt_tokens: 10,
      completion_tokens: 5,
      total_tokens: 15,
    });
    expect(usage?.totalTokens).toBe(15);
  });

  it("maps Anthropic usage fields", () => {
    const usage = normaliseProviderUsage("anthropic", {
      input_tokens: 20,
      output_tokens: 7,
    });
    expect(usage?.promptTokens).toBe(20);
    expect(usage?.completionTokens).toBe(7);
    expect(usage?.totalTokens).toBe(27);
  });

  it("returns null amount when tokens missing", () => {
    const estimate = estimateGenerationCost({
      provider: "gemini",
      tokenUsage: null,
    });
    expect(estimate?.amount).toBeNull();
  });
});
