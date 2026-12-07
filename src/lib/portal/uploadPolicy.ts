/** Validated portal upload kinds — never accept arbitrary executable payloads. */

export const PORTAL_ASSET_KINDS = [
  "logo",
  "image",
  "video",
  "brand_guidelines",
  "testimonial_asset",
  "website_content",
] as const;

export type PortalAssetKind = (typeof PORTAL_ASSET_KINDS)[number];

const KIND_TO_FOLDER: Record<PortalAssetKind, "brand_assets" | "feedback"> = {
  logo: "brand_assets",
  image: "brand_assets",
  video: "brand_assets",
  brand_guidelines: "brand_assets",
  testimonial_asset: "brand_assets",
  website_content: "brand_assets",
};

const KIND_MIME: Record<PortalAssetKind, string[]> = {
  logo: [
    "image/png",
    "image/jpeg",
    "image/webp",
    "image/svg+xml",
    "image/x-icon",
  ],
  image: ["image/png", "image/jpeg", "image/webp", "image/gif"],
  video: ["video/mp4", "video/webm", "video/quicktime"],
  brand_guidelines: [
    "application/pdf",
    "application/msword",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "image/png",
    "image/jpeg",
  ],
  testimonial_asset: ["image/png", "image/jpeg", "image/webp", "application/pdf"],
  website_content: [
    "text/plain",
    "text/markdown",
    "application/pdf",
    "application/msword",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ],
};

const MAX_BYTES: Record<PortalAssetKind, number> = {
  logo: 5 * 1024 * 1024,
  image: 15 * 1024 * 1024,
  video: 100 * 1024 * 1024,
  brand_guidelines: 25 * 1024 * 1024,
  testimonial_asset: 10 * 1024 * 1024,
  website_content: 10 * 1024 * 1024,
};

export function resolvePortalUpload(input: {
  kind: string;
  mimeType?: string | null;
  sizeBytes?: number | null;
  fileName: string;
}): {
  kind: PortalAssetKind;
  folderKey: "brand_assets" | "feedback";
  purpose: string;
} {
  if (!PORTAL_ASSET_KINDS.includes(input.kind as PortalAssetKind)) {
    throw new Error(`Unsupported asset kind: ${input.kind}`);
  }
  const kind = input.kind as PortalAssetKind;
  const mime = (input.mimeType ?? "").split(";")[0]!.trim().toLowerCase();
  if (mime && !KIND_MIME[kind].includes(mime)) {
    throw new Error(`MIME type ${mime} is not allowed for ${kind}.`);
  }
  if (input.sizeBytes != null && input.sizeBytes > MAX_BYTES[kind]) {
    throw new Error(`File exceeds max size for ${kind}.`);
  }
  if (!input.fileName.trim() || input.fileName.includes("..")) {
    throw new Error("Invalid file name.");
  }
  return {
    kind,
    folderKey: KIND_TO_FOLDER[kind],
    purpose: kind,
  };
}

export function maxBytesForKind(kind: PortalAssetKind): number {
  return MAX_BYTES[kind];
}
