import { ZodError } from "zod";
import {
  FORBIDDEN_SET,
  SUPPORTED_SET,
  isForbiddenComponentType,
} from "./registry";
import {
  websiteDocumentSchema,
  type WebsiteDocument,
} from "./schema";

export type WebsiteValidationIssue = {
  code: string;
  message: string;
  path?: string;
};

export type WebsiteValidationResult =
  | { ok: true; document: WebsiteDocument; warnings: string[] }
  | {
      ok: false;
      errors: WebsiteValidationIssue[];
      unsupportedTypes: string[];
    };

/**
 * Validate AI-generated website JSON.
 * Rejects unsupported/forbidden component types and executable payloads.
 * Does not execute any AI-generated code.
 */
export function validateWebsiteDocument(input: unknown): WebsiteValidationResult {
  const unsupportedTypes: string[] = [];
  const errors: WebsiteValidationIssue[] = [];

  // Pre-scan raw tree for forbidden / unknown types before Zod enum rejects
  if (input && typeof input === "object") {
    const comps = (input as { components?: unknown }).components;
    if (Array.isArray(comps)) {
      for (const raw of comps) {
        if (!raw || typeof raw !== "object") continue;
        const type = String((raw as { type?: unknown }).type ?? "");
        const id = String((raw as { id?: unknown }).id ?? "?");
        if (isForbiddenComponentType(type)) {
          unsupportedTypes.push(type);
          errors.push({
            code: "FORBIDDEN_COMPONENT",
            message: `Component type "${type}" is forbidden (id=${id}). Arbitrary code/HTML embeds are not executed.`,
            path: `components.${id}`,
          });
        } else if (type && !SUPPORTED_SET.has(type)) {
          unsupportedTypes.push(type);
          errors.push({
            code: "UNSUPPORTED_COMPONENT",
            message: `Component type "${type}" is not in the controlled registry (id=${id}).`,
            path: `components.${id}`,
          });
        }
      }
    }
  }

  if (errors.some((e) => e.code === "FORBIDDEN_COMPONENT")) {
    return { ok: false, errors, unsupportedTypes: [...new Set(unsupportedTypes)] };
  }

  try {
    const document = websiteDocumentSchema.parse(input);
    const idErrors = assertStableUniqueIds(document);
    if (idErrors.length) {
      return {
        ok: false,
        errors: idErrors,
        unsupportedTypes: [...new Set(unsupportedTypes)],
      };
    }

    // If unsupported listed in payload, treat as hard failure when types aren't supported
    const listedUnsupported = document.unsupportedComponents
      .map((u) => u.type)
      .filter((t) => !SUPPORTED_SET.has(t) || FORBIDDEN_SET.has(t));
    if (listedUnsupported.length > 0) {
      return {
        ok: false,
        errors: [
          {
            code: "UNSUPPORTED_IN_PAYLOAD",
            message:
              "Payload declares unsupported components that must be resolved before persistence.",
          },
          ...document.unsupportedComponents.map((u) => ({
            code: "UNSUPPORTED_COMPONENT",
            message: `${u.type}: ${u.reason}`,
            path: u.path ?? u.id,
          })),
        ],
        unsupportedTypes: [...new Set(listedUnsupported)],
      };
    }

    return { ok: true, document, warnings: [...document.warnings] };
  } catch (error) {
    if (error instanceof ZodError) {
      for (const issue of error.issues) {
        errors.push({
          code: "SCHEMA",
          message: issue.message,
          path: issue.path.join("."),
        });
      }
    } else {
      errors.push({
        code: "UNKNOWN",
        message: error instanceof Error ? error.message : "Validation failed",
      });
    }
    return {
      ok: false,
      errors,
      unsupportedTypes: [...new Set(unsupportedTypes)],
    };
  }
}

function assertStableUniqueIds(doc: WebsiteDocument): WebsiteValidationIssue[] {
  const errors: WebsiteValidationIssue[] = [];
  const seen = new Set<string>();

  const check = (id: string, kind: string) => {
    if (seen.has(id)) {
      errors.push({
        code: "DUPLICATE_ID",
        message: `Duplicate stable id "${id}" among ${kind}`,
        path: id,
      });
    }
    seen.add(id);
  };

  for (const page of doc.pages) check(page.id, "pages");
  for (const section of doc.sections) check(section.id, "sections");
  for (const comp of doc.components) check(comp.id, "components");
  for (const asset of doc.assetReferences) check(asset.id, "assetReferences");

  // Referential integrity
  const pageIds = new Set(doc.pages.map((p) => p.id));
  const sectionIds = new Set(doc.sections.map((s) => s.id));
  const componentIds = new Set(doc.components.map((c) => c.id));

  for (const page of doc.pages) {
    for (const sid of page.sectionIds) {
      if (!sectionIds.has(sid)) {
        errors.push({
          code: "DANGLING_REF",
          message: `Page ${page.id} references missing section ${sid}`,
        });
      }
    }
  }
  for (const section of doc.sections) {
    if (!pageIds.has(section.pageId)) {
      errors.push({
        code: "DANGLING_REF",
        message: `Section ${section.id} references missing page ${section.pageId}`,
      });
    }
    for (const cid of section.componentIds) {
      if (!componentIds.has(cid)) {
        errors.push({
          code: "DANGLING_REF",
          message: `Section ${section.id} references missing component ${cid}`,
        });
      }
    }
  }
  for (const comp of doc.components) {
    for (const child of comp.childrenIds) {
      if (!componentIds.has(child)) {
        errors.push({
          code: "DANGLING_REF",
          message: `Component ${comp.id} references missing child ${child}`,
        });
      }
    }
  }

  return errors;
}

/** Default max validation retry attempts when n8n re-prompts the provider. */
export const DEFAULT_VALIDATION_MAX_ATTEMPTS = 2;
