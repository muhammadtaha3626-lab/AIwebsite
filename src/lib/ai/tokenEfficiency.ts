/**
 * Token-efficient AI context helpers (deterministic — no AI calls).
 * Runtime AI remains exclusively in n8n.
 */

import { createHash } from "node:crypto";
import type { GenerationMode } from "./generationSchemas";

export const AI_CONTEXT_LIMITS = {
  maxRequirementSummaryChars: 6_000,
  maxBrandChars: 2_500,
  maxTranscriptExcerptChars: 3_000,
  maxPriorTranscripts: 2,
  maxWebsiteFullChars: 12_000,
  maxPageContextChars: 6_000,
  maxComponentContextChars: 4_000,
  maxInstructionsChars: 4_000,
  maxRelatedComponents: 12,
  cacheTtlHours: 168,
} as const;

export type DeterministicTask =
  | "database_query"
  | "client_identification"
  | "folder_lookup"
  | "file_organisation"
  | "json_validation"
  | "version_numbering"
  | "approval_check"
  | "publishing_permission"
  | "backup_scheduling";

/** Tasks that must never be delegated to AI. */
export const DETERMINISTIC_ONLY_TASKS: readonly DeterministicTask[] = [
  "database_query",
  "client_identification",
  "folder_lookup",
  "file_organisation",
  "json_validation",
  "version_numbering",
  "approval_check",
  "publishing_permission",
  "backup_scheduling",
] as const;

export function assertNotAiTask(task: DeterministicTask): void {
  if (DETERMINISTIC_ONLY_TASKS.includes(task)) {
    // Explicit marker for callers / tests — AI path must not handle these.
    return;
  }
}

export function truncateText(text: string, max: number): string {
  if (text.length <= max) return text;
  return `${text.slice(0, Math.max(0, max - 1))}…`;
}

export function hashContent(value: unknown): string {
  return createHash("sha256")
    .update(
      typeof value === "string" ? value : JSON.stringify(value ?? null),
    )
    .digest("hex");
}

/** Rough token estimate (~4 chars/token) for budget pre-checks. */
export function estimateTokensFromChars(chars: number): number {
  return Math.ceil(Math.max(0, chars) / 4);
}

export type RequirementSummary = {
  id: string;
  versionNumber: number;
  summary: Record<string, unknown>;
  truncated: boolean;
};

/**
 * Compress approved requirements to a summary — not full client history.
 */
export function summariseApprovedRequirements(
  payload: unknown,
  maxChars = AI_CONTEXT_LIMITS.maxRequirementSummaryChars,
): { summary: Record<string, unknown>; truncated: boolean; text: string } {
  const raw =
    payload && typeof payload === "object"
      ? (payload as Record<string, unknown>)
      : {};

  const preferredKeys = [
    "summary",
    "businessOverview",
    "goals",
    "audiences",
    "pages",
    "features",
    "brand",
    "constraints",
    "confirmedFacts",
    "assumptions",
  ];

  const summary: Record<string, unknown> = {};
  for (const key of preferredKeys) {
    if (key in raw) summary[key] = raw[key];
  }
  if (Object.keys(summary).length === 0) {
    summary.rawKeys = Object.keys(raw).slice(0, 20);
    summary.note = "Full payload omitted; keys listed only.";
  }

  let text = JSON.stringify(summary);
  const truncated = text.length > maxChars;
  if (truncated) text = truncateText(text, maxChars);
  return { summary: truncated ? { truncatedText: text } : summary, truncated, text };
}

type WebsiteLike = {
  pages?: Array<Record<string, unknown> & { id?: string }>;
  components?: Array<Record<string, unknown> & { id?: string; pageId?: string }>;
  designTokens?: unknown;
  site?: unknown;
  [key: string]: unknown;
};

/**
 * For small revisions, send only the relevant page or component context.
 */
export function sliceWebsiteContext(input: {
  websiteJson: unknown;
  mode: GenerationMode;
  targetPageId?: string | null;
  targetComponentId?: string | null;
}): {
  scope: "full" | "page" | "component" | "revise_compact";
  context: Record<string, unknown>;
  charCount: number;
  truncated: boolean;
} {
  const doc =
    input.websiteJson && typeof input.websiteJson === "object"
      ? (input.websiteJson as WebsiteLike)
      : {};

  if (input.mode === "component" && input.targetComponentId) {
    const components = Array.isArray(doc.components) ? doc.components : [];
    const target = components.find((c) => c.id === input.targetComponentId);
    const pageId =
      (target?.pageId as string | undefined) ??
      (typeof target?.page === "string" ? target.page : undefined);
    const related = components
      .filter(
        (c) =>
          c.id === input.targetComponentId ||
          (pageId && c.pageId === pageId),
      )
      .slice(0, AI_CONTEXT_LIMITS.maxRelatedComponents);
    const context = {
      scope: "component" as const,
      targetComponentId: input.targetComponentId,
      pageId: pageId ?? null,
      components: related,
      designTokens: doc.designTokens ?? null,
    };
    let text = JSON.stringify(context);
    const truncated = text.length > AI_CONTEXT_LIMITS.maxComponentContextChars;
    if (truncated) {
      text = truncateText(text, AI_CONTEXT_LIMITS.maxComponentContextChars);
      return {
        scope: "component",
        context: { truncatedText: text, targetComponentId: input.targetComponentId },
        charCount: text.length,
        truncated: true,
      };
    }
    return {
      scope: "component",
      context,
      charCount: text.length,
      truncated: false,
    };
  }

  if (input.mode === "page" && input.targetPageId) {
    const pages = Array.isArray(doc.pages) ? doc.pages : [];
    const page = pages.find((p) => p.id === input.targetPageId);
    const components = Array.isArray(doc.components) ? doc.components : [];
    const pageComponents = components
      .filter((c) => c.pageId === input.targetPageId)
      .slice(0, AI_CONTEXT_LIMITS.maxRelatedComponents);
    const context = {
      scope: "page" as const,
      targetPageId: input.targetPageId,
      page: page ?? null,
      components: pageComponents,
      designTokens: doc.designTokens ?? null,
    };
    let text = JSON.stringify(context);
    const truncated = text.length > AI_CONTEXT_LIMITS.maxPageContextChars;
    if (truncated) {
      text = truncateText(text, AI_CONTEXT_LIMITS.maxPageContextChars);
      return {
        scope: "page",
        context: { truncatedText: text, targetPageId: input.targetPageId },
        charCount: text.length,
        truncated: true,
      };
    }
    return { scope: "page", context, charCount: text.length, truncated: false };
  }

  // new_design / revise_design — compact, still capped
  const max =
    input.mode === "revise_design"
      ? AI_CONTEXT_LIMITS.maxWebsiteFullChars
      : AI_CONTEXT_LIMITS.maxWebsiteFullChars;
  const compact = {
    scope: input.mode === "revise_design" ? "revise_compact" : "full",
    pageIds: (doc.pages ?? []).map((p) => p.id).filter(Boolean).slice(0, 40),
    componentIds: (doc.components ?? [])
      .map((c) => c.id)
      .filter(Boolean)
      .slice(0, 80),
    designTokens: doc.designTokens ?? null,
    site: doc.site ?? null,
    // Include truncated full JSON only when under cap; otherwise ids only
  };
  let text = JSON.stringify({ ...compact, websiteJson: doc });
  let truncated = false;
  if (text.length > max) {
    text = JSON.stringify(compact);
    truncated = true;
    if (text.length > max) {
      text = truncateText(text, max);
    }
  }
  return {
    scope: input.mode === "revise_design" ? "revise_compact" : "full",
    context: truncated
      ? { ...compact, truncated: true, note: "Full website JSON omitted to save tokens." }
      : { ...compact, websiteJson: doc },
    charCount: text.length,
    truncated,
  };
}

export type GenerationAiContext = {
  schemaVersion: "1.0.0";
  clientId: string;
  projectId: string;
  contextHash: string;
  estimatedTokens: number;
  fromCache: boolean;
  latestApprovedRequirement: RequirementSummary | null;
  brandGuidelines: { truncated: boolean; text: string } | null;
  transcriptExcerpts: Array<{
    id: string;
    preview: string;
    capturedAt: string | null;
  }>;
  currentWebsite: {
    versionId: string | null;
    versionNumber: number | null;
    contentHash: string | null;
    slice: ReturnType<typeof sliceWebsiteContext>;
  } | null;
  requestedChange: {
    mode: GenerationMode;
    instructions: string | null;
    targetPageId: string | null;
    targetComponentId: string | null;
  };
  preserveOutsideAi: {
    note: string;
    originalRequirementVersionId: string | null;
    originalWebsiteVersionId: string | null;
  };
  deterministicReminder: typeof DETERMINISTIC_ONLY_TASKS;
};
