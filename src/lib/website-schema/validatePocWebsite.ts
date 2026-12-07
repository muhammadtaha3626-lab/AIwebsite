import { z } from "zod";
import type { PocWebsiteDocument } from "@/types/website-poc";

const componentSchema: z.ZodType<{
  id: string;
  type: "container" | "heading" | "text" | "image" | "button";
  props?: Record<string, unknown>;
  styles?: Record<string, unknown>;
  children?: unknown[];
}> = z.lazy(() =>
  z
    .object({
      id: z.string().min(1),
      type: z.enum(["container", "heading", "text", "image", "button"]),
      props: z.record(z.string(), z.unknown()).optional(),
      styles: z.record(z.string(), z.unknown()).optional(),
      children: z.array(componentSchema).optional(),
    })
    .strict(),
);

export const pocWebsiteSchema = z
  .object({
    schemaVersion: z.literal("0.1.0-poc"),
    site: z
      .object({
        id: z.string().min(1),
        name: z.string().min(1),
        locale: z.string().optional(),
        pages: z
          .array(
            z
              .object({
                id: z.string().min(1),
                title: z.string().min(1),
                slug: z.string().min(1),
                root: componentSchema,
              })
              .strict(),
          )
          .min(1),
      })
      .strict(),
    assets: z
      .array(
        z
          .object({
            id: z.string().min(1),
            kind: z.literal("image"),
            url: z.string().min(1),
            alt: z.string().optional(),
          })
          .strict(),
      )
      .optional(),
    warnings: z.array(z.string()).optional(),
    unsupportedComponents: z
      .array(
        z
          .object({
            id: z.string(),
            type: z.string(),
            reason: z.string(),
          })
          .strict(),
      )
      .optional(),
  })
  .strict();

export function validatePocWebsite(input: unknown): PocWebsiteDocument {
  return pocWebsiteSchema.parse(input) as PocWebsiteDocument;
}

export function collectComponentIds(doc: PocWebsiteDocument): string[] {
  const ids: string[] = [];

  const walk = (node: {
    id: string;
    children?: Array<{ id: string; children?: unknown[] }>;
  }) => {
    ids.push(node.id);
    for (const child of node.children ?? []) {
      walk(child as { id: string; children?: Array<{ id: string }> });
    }
  };

  for (const page of doc.site.pages) {
    walk(page.root);
  }

  return ids;
}
