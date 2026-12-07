import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  validateAiGenerationResponse,
  AI_RESPONSE_CONTRACT_VERSION,
} from "./responseContract";
import { estimateGenerationCost } from "./costEstimate";
import { validateWebsiteDocument } from "@/lib/website-schema/validate";

const websiteFixture = JSON.parse(
  readFileSync(
    join(process.cwd(), "packages/website-schema/fixtures/website-v1-minimal.json"),
    "utf8",
  ),
);

const openaiFixture = JSON.parse(
  readFileSync(
    join(
      process.cwd(),
      "packages/website-schema/fixtures/ai-response-openai.fixture.json",
    ),
    "utf8",
  ),
);

describe("shared AI response contract", () => {
  it("validates OpenAI / Gemini / Claude fixture envelopes against the same website schema", () => {
    const providers = ["openai", "gemini", "anthropic"] as const;
    for (const provider of providers) {
      const websiteCheck = validateWebsiteDocument(websiteFixture);
      expect(websiteCheck.ok).toBe(true);

      const envelope = validateAiGenerationResponse({
        ...openaiFixture,
        provider,
        model: `${provider}-configurable-model-id`,
        website: websiteFixture,
      });
      expect(envelope.contractVersion).toBe(AI_RESPONSE_CONTRACT_VERSION);
      expect(envelope.provider).toBe(provider);
      expect(envelope.website?.schemaVersion).toBe("1.0.0");
    }
  });

  it("rejects Cursor as a runtime provider in the contract", () => {
    expect(() =>
      validateAiGenerationResponse({
        ...openaiFixture,
        provider: "openai",
        website: websiteFixture,
        runtimeProvider: "cursor",
      }),
    ).toThrow(/Cursor/i);
  });

  it("estimates cost from fixture token usage without claiming live billing", () => {
    const estimate = estimateGenerationCost({
      provider: "openai",
      tokenUsage: openaiFixture.tokenUsage,
    });
    expect(estimate?.estimated).toBe(true);
    expect(estimate?.amount).toBeGreaterThan(0);
    expect(estimate?.basis).toMatch(/Estimate/);
  });

  it("does not treat fixture provider responses as live integrations", () => {
    const envelope = validateAiGenerationResponse({
      ...openaiFixture,
      website: websiteFixture,
    });
    // Fixtures are for schema/contract tests only
    expect(envelope.costEstimate?.estimated).toBe(true);
    expect(websiteFixture.warnings).toContain("fixture_only");
  });
});
