import { describe, expect, it } from "vitest";
import {
  AI_CONTEXT_LIMITS,
  DETERMINISTIC_ONLY_TASKS,
  assertNotAiTask,
  estimateTokensFromChars,
  hashContent,
  sliceWebsiteContext,
  summariseApprovedRequirements,
  truncateText,
} from "./tokenEfficiency";

const sampleWebsite = {
  pages: [
    { id: "page_home", title: "Home" },
    { id: "page_about", title: "About" },
  ],
  components: [
    { id: "cmp_a", pageId: "page_home", type: "heading" },
    { id: "cmp_b", pageId: "page_home", type: "text" },
    { id: "cmp_c", pageId: "page_about", type: "text" },
  ],
  designTokens: { colors: { primary: "#123" } },
  site: { name: "Demo" },
};

describe("tokenEfficiency", () => {
  it("lists deterministic-only tasks that must not use AI", () => {
    expect(DETERMINISTIC_ONLY_TASKS).toContain("database_query");
    expect(DETERMINISTIC_ONLY_TASKS).toContain("approval_check");
    expect(DETERMINISTIC_ONLY_TASKS).toContain("publishing_permission");
    expect(() => assertNotAiTask("json_validation")).not.toThrow();
  });

  it("summarises approved requirements without shipping full history keys blindly", () => {
    const payload = {
      summary: "Build a local bakery site",
      goals: ["orders", "menu"],
      hugeUnusedBlob: "x".repeat(20_000),
      confirmedFacts: ["Open Tue–Sat"],
    };
    const result = summariseApprovedRequirements(payload);
    expect(result.text.length).toBeLessThanOrEqual(
      AI_CONTEXT_LIMITS.maxRequirementSummaryChars,
    );
    expect(result.text).toContain("bakery");
    expect(result.text).not.toContain("hugeUnusedBlob");
  });

  it("slices page/component context instead of full website for small revisions", () => {
    const page = sliceWebsiteContext({
      websiteJson: sampleWebsite,
      mode: "page",
      targetPageId: "page_home",
    });
    expect(page.scope).toBe("page");
    expect(JSON.stringify(page.context)).toContain("page_home");
    expect(JSON.stringify(page.context)).not.toContain("page_about");

    const component = sliceWebsiteContext({
      websiteJson: sampleWebsite,
      mode: "component",
      targetComponentId: "cmp_a",
    });
    expect(component.scope).toBe("component");
    expect(JSON.stringify(component.context)).toContain("cmp_a");
  });

  it("hashes content deterministically and estimates tokens", () => {
    expect(hashContent({ a: 1 })).toBe(hashContent({ a: 1 }));
    expect(hashContent({ a: 1 })).not.toBe(hashContent({ a: 2 }));
    expect(estimateTokensFromChars(400)).toBe(100);
    expect(truncateText("abcdef", 4)).toBe("abc…");
  });

  it("keeps client cache keys distinct via content hash + client id contract", () => {
    const clientA = hashContent({ clientId: "aaa", body: "same" });
    const clientB = hashContent({ clientId: "bbb", body: "same" });
    expect(clientA).not.toBe(clientB);
  });
});
