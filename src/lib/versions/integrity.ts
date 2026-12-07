import { createHash } from "node:crypto";
import { canonicalJson } from "@/lib/website-schema/contentHash";
import type { WebsiteDocument } from "@/lib/website-schema/schema";

export type VersionSnapshotPayload = {
  websiteId: string;
  projectId: string;
  clientId: string;
  websiteJson: unknown;
  elementorData: unknown;
  designTokens: unknown;
  contentSnapshot: unknown;
  assetManifest: unknown;
  dependencyManifest: unknown;
};

/**
 * Content hash over website JSON only (approval / conflict detection).
 */
export function hashWebsiteJson(websiteJson: unknown): string {
  return createHash("sha256").update(canonicalJson(websiteJson)).digest("hex");
}

/**
 * Full integrity checksum over the immutable snapshot envelope
 * (JSON + Elementor + tokens + manifests). Provider-independent.
 */
export function computeIntegrityChecksum(payload: VersionSnapshotPayload): string {
  return createHash("sha256")
    .update(
      canonicalJson({
        websiteId: payload.websiteId,
        projectId: payload.projectId,
        clientId: payload.clientId,
        websiteJson: payload.websiteJson,
        elementorData: payload.elementorData ?? null,
        designTokens: payload.designTokens ?? {},
        contentSnapshot: payload.contentSnapshot ?? {},
        assetManifest: payload.assetManifest ?? [],
        dependencyManifest: payload.dependencyManifest ?? {},
      }),
    )
    .digest("hex");
}

export function verifyIntegrityChecksum(
  payload: VersionSnapshotPayload,
  expected: string,
): { ok: true } | { ok: false; expected: string; actual: string } {
  const actual = computeIntegrityChecksum(payload);
  if (actual === expected) return { ok: true };
  return { ok: false, expected, actual };
}

export function buildAssetManifest(websiteJson: unknown): unknown[] {
  if (!websiteJson || typeof websiteJson !== "object") return [];
  const doc = websiteJson as Partial<WebsiteDocument>;
  if (Array.isArray(doc.assetReferences)) {
    return doc.assetReferences.map((a) => ({
      id: a.id,
      kind: a.kind,
      driveFileId: a.driveFileId ?? null,
      contentHash: a.contentHash ?? null,
      urlPresent: Boolean(a.url),
    }));
  }
  return [];
}

export function buildDependencyManifest(input: {
  provider?: string | null;
  model?: string | null;
  elementorVersion?: string | null;
  schemaVersion?: string | null;
  registryVersion?: string;
}): Record<string, unknown> {
  return {
    schemaVersion: input.schemaVersion ?? "1.0.0",
    registryVersion: input.registryVersion ?? "1.0.0",
    provider: input.provider ?? null,
    model: input.model ?? null,
    elementorVersion: input.elementorVersion ?? null,
    note: "Dependencies recorded at snapshot time; restore validates presence without AI regeneration.",
  };
}

export function buildContentSnapshot(websiteJson: unknown): Record<string, unknown> {
  if (!websiteJson || typeof websiteJson !== "object") return {};
  const doc = websiteJson as Partial<WebsiteDocument>;
  return {
    content: doc.content ?? {},
    pages: (doc.pages ?? []).map((p) => ({
      id: p.id,
      slug: p.slug,
      title: p.title,
    })),
  };
}
