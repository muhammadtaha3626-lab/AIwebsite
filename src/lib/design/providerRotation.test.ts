import { describe, expect, it } from "vitest";
import {
  designAgentHeadline,
  designProviderLabel,
} from "./providerRotation";

describe("providerRotation client labels", () => {
  it("uses ChatGPT / Claude / Gemini names for clients", () => {
    expect(designProviderLabel("openai")).toBe("ChatGPT");
    expect(designProviderLabel("chatgpt")).toBe("ChatGPT");
    expect(designProviderLabel("anthropic")).toBe("Claude");
    expect(designProviderLabel("gemini")).toBe("Gemini");
  });

  it("builds a clear agent + model headline", () => {
    expect(
      designAgentHeadline({
        provider: "anthropic",
        model: "claude-sonnet-3-5",
      }),
    ).toEqual({
      agent: "Claude",
      model: "claude-sonnet-3-5",
      summary: "Created by Claude · claude-sonnet-3-5",
    });

    expect(
      designAgentHeadline({
        providerLabel: "GPT",
        model: "gpt-4.1",
      }).agent,
    ).toBe("ChatGPT");
  });
});
