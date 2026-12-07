import { z } from "zod";
import {
  SUPPORTED_COMPONENT_TYPES,
  WEBSITE_SCHEMA_VERSION,
} from "./registry";

const seoSchema = z
  .object({
    title: z.string().max(200).optional(),
    description: z.string().max(500).optional(),
    canonicalUrl: z.string().max(2000).optional(),
    ogImageAssetId: z.string().max(200).optional(),
    noIndex: z.boolean().optional(),
  })
  .strict();

const designTokensSchema = z
  .object({
    colors: z.record(z.string(), z.string()).default({}),
    typography: z
      .object({
        fontFamilies: z.record(z.string(), z.string()).default({}),
        scales: z.record(z.string(), z.unknown()).default({}),
      })
      .strict()
      .default({ fontFamilies: {}, scales: {} }),
    spacing: z.record(z.string(), z.unknown()).default({}),
    radii: z.record(z.string(), z.unknown()).default({}),
    shadows: z.record(z.string(), z.unknown()).default({}),
  })
  .strict();

const navigationItemSchema = z
  .object({
    id: z.string().min(1).max(120),
    label: z.string().min(1).max(200),
    pageId: z.string().max(120).optional(),
    href: z.string().max(2000).optional(),
    children: z.array(z.string()).default([]),
  })
  .strict();

/**
 * Component node — stable IDs required. No executable code fields.
 */
export const websiteComponentSchema = z
  .object({
    id: z.string().min(1).max(120),
    type: z.enum(SUPPORTED_COMPONENT_TYPES),
    props: z.record(z.string(), z.unknown()).default({}),
    styles: z.record(z.string(), z.unknown()).default({}),
    childrenIds: z.array(z.string()).default([]),
    contentKey: z.string().max(120).optional(),
    meta: z
      .object({
        source: z.enum(["ai", "elementor", "import", "manual"]).optional(),
        locked: z.boolean().optional(),
      })
      .strict()
      .optional(),
  })
  .strict()
  .superRefine((comp, ctx) => {
    // Reject any attempt to smuggle executable payloads
    const forbiddenKeys = ["code", "script", "javascript", "php", "eval", "html"];
    for (const key of Object.keys(comp.props)) {
      if (forbiddenKeys.includes(key.toLowerCase())) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Executable prop "${key}" is not allowed on components.`,
          path: ["props", key],
        });
      }
    }
  });

const sectionSchema = z
  .object({
    id: z.string().min(1).max(120),
    pageId: z.string().min(1).max(120),
    type: z.string().min(1).max(80).default("section"),
    title: z.string().max(200).optional(),
    componentIds: z.array(z.string()).default([]),
    props: z.record(z.string(), z.unknown()).default({}),
    styles: z.record(z.string(), z.unknown()).default({}),
  })
  .strict();

const pageSchema = z
  .object({
    id: z.string().min(1).max(120),
    slug: z.string().min(1).max(200),
    title: z.string().min(1).max(200),
    sectionIds: z.array(z.string()).default([]),
    seo: seoSchema.default({}),
  })
  .strict();

const assetReferenceSchema = z
  .object({
    id: z.string().min(1).max(120),
    kind: z.enum(["image", "video", "file", "font"]),
    driveFileId: z.string().max(200).optional(),
    url: z.string().max(2000).optional(),
    alt: z.string().max(500).optional(),
    mimeType: z.string().max(120).optional(),
    contentHash: z.string().max(128).optional(),
  })
  .strict();

/**
 * Versioned website JSON — shared by all AI providers.
 */
export const websiteDocumentSchema = z
  .object({
    schemaVersion: z.literal(WEBSITE_SCHEMA_VERSION),
    websiteId: z.string().min(1).max(120),
    projectId: z.string().uuid(),
    siteSettings: z
      .object({
        name: z.string().min(1).max(200),
        locale: z.string().max(20).default("en"),
        faviconAssetId: z.string().max(120).optional(),
        tagline: z.string().max(300).optional(),
      })
      .strict(),
    designTokens: designTokensSchema.default({
      colors: {},
      typography: { fontFamilies: {}, scales: {} },
      spacing: {},
      radii: {},
      shadows: {},
    }),
    navigation: z
      .object({
        items: z.array(navigationItemSchema).default([]),
      })
      .strict()
      .default({ items: [] }),
    pages: z.array(pageSchema).min(1),
    sections: z.array(sectionSchema).default([]),
    components: z.array(websiteComponentSchema).default([]),
    content: z.record(z.string(), z.unknown()).default({}),
    assetReferences: z.array(assetReferenceSchema).default([]),
    responsiveSettings: z
      .object({
        breakpoints: z.record(z.string(), z.unknown()).default({}),
        mobileFirst: z.boolean().default(true),
      })
      .strict()
      .default({ breakpoints: {}, mobileFirst: true }),
    seo: seoSchema.default({}),
    warnings: z.array(z.string()).default([]),
    unsupportedComponents: z
      .array(
        z
          .object({
            id: z.string(),
            type: z.string(),
            reason: z.string(),
            path: z.string().optional(),
          })
          .strict(),
      )
      .default([]),
  })
  .strict();

export type WebsiteDocument = z.infer<typeof websiteDocumentSchema>;
export type WebsiteComponent = z.infer<typeof websiteComponentSchema>;
