import { describe, expect, it } from "vitest";
import {
  buildSupportedElementorExport,
  mapElementorExportToPatches,
} from "./elementorMap";
import {
  checkOptimisticConcurrency,
  detectSimultaneousConflicts,
} from "./occ";
import { applyComponentPatches } from "./patch";
import { hashWebsiteJson } from "@/lib/versions/integrity";
import type { WebsiteDocument } from "@/lib/website-schema/schema";
import type { ComponentPatch } from "./types";

const projectId = "11111111-1111-4111-8111-111111111111";

function gptHomepage(): WebsiteDocument {
  return {
    schemaVersion: "1.0.0",
    websiteId: "site_sync",
    projectId,
    siteSettings: { name: "Sync Co", locale: "en" },
    designTokens: {
      colors: { primary: "#003366" },
      typography: { fontFamilies: {}, scales: {} },
      spacing: {},
      radii: {},
      shadows: {},
    },
    navigation: { items: [] },
    pages: [
      {
        id: "page_home",
        slug: "/",
        title: "Home",
        sectionIds: ["sec_hero"],
        seo: {},
      },
    ],
    sections: [
      {
        id: "sec_hero",
        pageId: "page_home",
        type: "section",
        componentIds: ["cmp_heading"],
        props: {},
        styles: {},
      },
    ],
    components: [
      {
        id: "cmp_heading",
        type: "heading",
        props: { text: "Welcome from GPT", level: 1 },
        styles: {},
        childrenIds: [],
        meta: { source: "ai" },
      },
    ],
    content: {},
    assetReferences: [],
    responsiveSettings: { breakpoints: {}, mobileFirst: true },
    seo: {},
    warnings: [],
    unsupportedComponents: [],
  };
}

describe("two-way AI ↔ Elementor sync (supported components)", () => {
  it("keeps manual heading when Claude adds testimonials", () => {
    // 1) GPT generates homepage
    const v1 = gptHomepage();
    expect(v1.components[0]!.props.text).toBe("Welcome from GPT");

    // 2) Designer changes heading in Elementor
    const elementorAfterManual = buildSupportedElementorExport(v1).map((node) => {
      if (node.settings?.aiwp_platform_id === "cmp_heading") {
        return {
          ...node,
          settings: { ...node.settings, title: "Designer Heading" },
        };
      }
      return node;
    });

    const mapped = mapElementorExportToPatches({
      websiteJson: v1,
      elementorData: elementorAfterManual,
    });
    expect(mapped.blockedDestructive).toBe(false);
    expect(mapped.patches.some((p) => p.fieldPath === "props.text")).toBe(true);

    const afterManual = applyComponentPatches(v1, mapped.patches);
    expect(afterManual.blocked).toEqual([]);
    const v2 = afterManual.document;
    expect(v2.components.find((c) => c.id === "cmp_heading")!.props.text).toBe(
      "Designer Heading",
    );
    // Service marks Elementor as source on applied components
    const heading = v2.components.find((c) => c.id === "cmp_heading")!;
    heading.meta = { source: "elementor" };

    // 3) Claude adds testimonial section (base = v2 conceptually; patches from v1 would be stale on heading)
    const claudePatches: ComponentPatch[] = [
      {
        componentId: "sec_testimonials",
        fieldPath: "",
        operation: "add_section",
        nextValue: null,
        section: {
          id: "sec_testimonials",
          pageId: "page_home",
          type: "section",
          componentIds: ["cmp_testimonials"],
          props: {},
          styles: {},
        },
        component: {
          id: "cmp_testimonials",
          type: "testimonials",
          props: { heading: "What clients say" },
          styles: {},
          childrenIds: [],
          meta: { source: "ai" },
        },
      },
    ];

    // OCC: Claude thought base was v1 (stale) but current is v2 with manual heading
    const occ = checkOptimisticConcurrency({
      baseVersionId: "v1",
      currentVersionId: "v2",
      currentHash: hashWebsiteJson(v2),
      baseDocument: v1,
      currentDocument: v2,
      proposedPatches: claudePatches,
    });

    // Testimonials add does not overlap heading → merge is safe
    expect(occ.stale).toBe(true);
    if (!occ.stale) throw new Error("expected stale OCC");
    expect(occ.blocked).toBe(false);
    expect(occ.safePatches.length).toBe(1);

    const afterClaude = applyComponentPatches(v2, occ.safePatches);
    const v3 = afterClaude.document;

    expect(v3.components.find((c) => c.id === "cmp_heading")!.props.text).toBe(
      "Designer Heading",
    );
    expect(v3.components.some((c) => c.id === "cmp_testimonials")).toBe(true);
    expect(v3.sections.some((s) => s.id === "sec_testimonials")).toBe(true);
    expect(v3.pages[0]!.sectionIds).toContain("sec_testimonials");

    // All versions conceptually remain: hashes differ
    expect(hashWebsiteJson(v1)).not.toBe(hashWebsiteJson(v2));
    expect(hashWebsiteJson(v2)).not.toBe(hashWebsiteJson(v3));
  });

  it("detects simultaneous conflicting heading edits", () => {
    const base = gptHomepage();
    const designerPatch: ComponentPatch[] = [
      {
        componentId: "cmp_heading",
        fieldPath: "props.text",
        previousValue: "Welcome from GPT",
        nextValue: "Designer Heading",
        operation: "set",
      },
    ];
    const aiPatch: ComponentPatch[] = [
      {
        componentId: "cmp_heading",
        fieldPath: "props.text",
        previousValue: "Welcome from GPT",
        nextValue: "AI Rewritten Title",
        operation: "set",
      },
    ];

    const conflicts = detectSimultaneousConflicts(designerPatch, aiPatch);
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0]!.componentId).toBe("cmp_heading");
    expect(conflicts[0]!.fieldPath).toBe("props.text");

    const afterDesigner = applyComponentPatches(base, designerPatch).document;
    const occ = checkOptimisticConcurrency({
      baseVersionId: "v1",
      currentVersionId: "v2",
      currentHash: hashWebsiteJson(afterDesigner),
      baseDocument: base,
      currentDocument: afterDesigner,
      proposedPatches: aiPatch,
    });
    expect(occ.stale).toBe(true);
    if (!occ.stale) throw new Error("expected stale OCC");
    expect(occ.blocked).toBe(true);
    expect(occ.conflictingFields[0]!.proposedValue).toBe("AI Rewritten Title");
    expect(occ.conflictingFields[0]!.currentValue).toBe("Designer Heading");
  });

  it("preserves unsupported Elementor nodes without destructive wipe", () => {
    const doc = gptHomepage();
    const mixedExport = [
      ...buildSupportedElementorExport(doc),
      {
        id: "native_pro_widget",
        elType: "widget",
        widgetType: "form",
        settings: { form_name: "Contact" },
        elements: [],
      },
    ];
    const mapped = mapElementorExportToPatches({
      websiteJson: doc,
      elementorData: mixedExport,
    });
    expect(mapped.unsupportedPreserved).toBe(true);
    expect(mapped.blockedDestructive).toBe(false);
  });

  it("does not claim unsupported types as syncable adds", () => {
    const doc = gptHomepage();
    const result = applyComponentPatches(doc, [
      {
        componentId: "cmp_evil",
        fieldPath: "",
        operation: "add_component",
        componentType: "raw_html",
        nextValue: null,
        component: {
          id: "cmp_evil",
          type: "raw_html",
          props: { html: "<script>" },
          styles: {},
          childrenIds: [],
        },
      },
    ]);
    expect(result.applied).toHaveLength(0);
    expect(result.blocked[0]).toMatch(/unsupported/i);
  });
});
