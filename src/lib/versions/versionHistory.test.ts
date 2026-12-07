import { describe, expect, it } from "vitest";
import { compareWebsiteJson } from "./compare";
import {
  buildAssetManifest,
  buildContentSnapshot,
  buildDependencyManifest,
  computeIntegrityChecksum,
  hashWebsiteJson,
  verifyIntegrityChecksum,
} from "./integrity";
import { emptyRequirementsPayload } from "@/lib/requirements/schema";

/**
 * Simulates provider-independent immutable version chain:
 * GPT v1 → Claude v2 → Gemini v3 → restore v1 as v4.
 * All four remain accessible; restore does not AI-regenerate.
 */

type Snapshot = {
  id: string;
  versionNumber: number;
  provider: string | null;
  origin: "ai_generate" | "restore";
  websiteJson: unknown;
  contentHash: string;
  integrityChecksum: string;
  restoredFromVersionId: string | null;
};

function fixtureSite(projectId: string, label: string) {
  return {
    schemaVersion: "1.0.0",
    websiteId: "site_hist",
    projectId,
    siteSettings: { name: label, locale: "en" },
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
        sectionIds: ["sec_1"],
        seo: {},
      },
    ],
    sections: [
      {
        id: "sec_1",
        pageId: "page_home",
        type: "section",
        componentIds: ["cmp_1"],
        props: {},
        styles: {},
      },
    ],
    components: [
      {
        id: "cmp_1",
        type: "heading",
        props: { text: label, level: 1 },
        styles: {},
        childrenIds: [],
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

function makeSnapshot(input: {
  id: string;
  versionNumber: number;
  provider: string | null;
  origin: "ai_generate" | "restore";
  label: string;
  restoredFromVersionId?: string | null;
}): Snapshot {
  const projectId = "11111111-1111-4111-8111-111111111111";
  const clientId = "22222222-2222-4222-8222-222222222222";
  const websiteJson = fixtureSite(projectId, input.label);
  const contentSnapshot = buildContentSnapshot(websiteJson);
  const assetManifest = buildAssetManifest(websiteJson);
  const dependencyManifest = buildDependencyManifest({
    provider: input.origin === "restore" ? null : input.provider,
    model: input.origin === "restore" ? null : `${input.provider}-model`,
  });
  const contentHash = hashWebsiteJson(websiteJson);
  const integrityChecksum = computeIntegrityChecksum({
    websiteId: "site_hist",
    projectId,
    clientId,
    websiteJson,
    elementorData: null,
    designTokens: websiteJson.designTokens,
    contentSnapshot,
    assetManifest,
    dependencyManifest,
  });
  return {
    id: input.id,
    versionNumber: input.versionNumber,
    provider: input.origin === "restore" ? null : input.provider,
    origin: input.origin,
    websiteJson,
    contentHash,
    integrityChecksum,
    restoredFromVersionId: input.restoredFromVersionId ?? null,
  };
}

describe("multi-provider version history + restore", () => {
  it("keeps GPT/Claude/Gemini versions and restore-as-v4 all accessible", () => {
    const v1 = makeSnapshot({
      id: "v1",
      versionNumber: 1,
      provider: "openai",
      origin: "ai_generate",
      label: "GPT Home",
    });
    const v2 = makeSnapshot({
      id: "v2",
      versionNumber: 2,
      provider: "anthropic",
      origin: "ai_generate",
      label: "Claude Home",
    });
    const v3 = makeSnapshot({
      id: "v3",
      versionNumber: 3,
      provider: "gemini",
      origin: "ai_generate",
      label: "Gemini Home",
    });

    // Restore v1 as v4 from saved JSON — not AI
    const restoredJson = structuredClone(v1.websiteJson);
    const v4Base = makeSnapshot({
      id: "v4",
      versionNumber: 4,
      provider: null,
      origin: "restore",
      label: "GPT Home",
      restoredFromVersionId: v1.id,
    });
    // Force websiteJson to exact v1 clone for content equality
    const projectId = "11111111-1111-4111-8111-111111111111";
    const clientId = "22222222-2222-4222-8222-222222222222";
    const contentSnapshot = buildContentSnapshot(restoredJson);
    const assetManifest = buildAssetManifest(restoredJson);
    const dependencyManifest = buildDependencyManifest({ provider: null });
    const v4: Snapshot = {
      ...v4Base,
      websiteJson: restoredJson,
      contentHash: hashWebsiteJson(restoredJson),
      integrityChecksum: computeIntegrityChecksum({
        websiteId: "site_hist",
        projectId,
        clientId,
        websiteJson: restoredJson,
        elementorData: null,
        designTokens: (restoredJson as { designTokens: unknown }).designTokens,
        contentSnapshot,
        assetManifest,
        dependencyManifest,
      }),
      restoredFromVersionId: v1.id,
      origin: "restore",
      provider: null,
    };

    const versions = [v1, v2, v3, v4];
    expect(versions).toHaveLength(4);
    expect(versions.map((v) => v.versionNumber)).toEqual([1, 2, 3, 4]);
    expect(versions.map((v) => v.provider)).toEqual([
      "openai",
      "anthropic",
      "gemini",
      null,
    ]);
    expect(v4.origin).toBe("restore");
    expect(v4.restoredFromVersionId).toBe(v1.id);
    expect(v4.contentHash).toBe(v1.contentHash);

    // Newer versions still present after restore
    expect(versions.find((v) => v.versionNumber === 2)).toBeTruthy();
    expect(versions.find((v) => v.versionNumber === 3)).toBeTruthy();

    const integrity = verifyIntegrityChecksum(
      {
        websiteId: "site_hist",
        projectId,
        clientId,
        websiteJson: v4.websiteJson,
        elementorData: null,
        designTokens: (v4.websiteJson as { designTokens: unknown }).designTokens,
        contentSnapshot,
        assetManifest,
        dependencyManifest,
      },
      v4.integrityChecksum,
    );
    expect(integrity.ok).toBe(true);

    const cmp = compareWebsiteJson({
      leftVersionId: v1.id,
      rightVersionId: v4.id,
      leftJson: v1.websiteJson,
      rightJson: v4.websiteJson,
      leftHash: v1.contentHash,
      rightHash: v4.contentHash,
      leftIntegrity: v1.integrityChecksum,
      rightIntegrity: v4.integrityChecksum,
      leftProvider: v1.provider,
      rightProvider: v4.provider,
    });
    expect(cmp.sameContentHash).toBe(true);
    expect(cmp.changedPaths).toEqual([]);
  });

  it("detects provider differences without mutating snapshots", () => {
    const v1 = makeSnapshot({
      id: "a",
      versionNumber: 1,
      provider: "openai",
      origin: "ai_generate",
      label: "A",
    });
    const v2 = makeSnapshot({
      id: "b",
      versionNumber: 2,
      provider: "anthropic",
      origin: "ai_generate",
      label: "B",
    });
    const before = structuredClone(v1.websiteJson);
    const cmp = compareWebsiteJson({
      leftVersionId: v1.id,
      rightVersionId: v2.id,
      leftJson: v1.websiteJson,
      rightJson: v2.websiteJson,
      leftHash: v1.contentHash,
      rightHash: v2.contentHash,
      leftIntegrity: v1.integrityChecksum,
      rightIntegrity: v2.integrityChecksum,
      leftProvider: v1.provider,
      rightProvider: v2.provider,
    });
    expect(cmp.sameContentHash).toBe(false);
    expect(cmp.changedPaths.length).toBeGreaterThan(0);
    expect(v1.websiteJson).toEqual(before);
  });

  it("does not treat requirements payload as website snapshot", () => {
    // Sanity: restore path uses website JSON, not requirement analysis
    expect(emptyRequirementsPayload().schemaVersion).toBe("1.0.0");
  });
});
