import { canonicalJson } from "@/lib/website-schema/contentHash";
import type { WebsiteDocument } from "@/lib/website-schema/schema";
import { diffComponentFields } from "./patch";
import type {
  ComponentPatch,
  ConflictingField,
  OccCheckResult,
} from "./types";

function getField(doc: WebsiteDocument, componentId: string, fieldPath: string) {
  const component = doc.components.find((c) => c.id === componentId);
  if (!component) return undefined;
  if (!fieldPath) return component;
  const parts = fieldPath.split(".");
  let cur: unknown = component;
  for (const p of parts) {
    if (cur == null || typeof cur !== "object") return undefined;
    cur = (cur as Record<string, unknown>)[p];
  }
  return cur;
}

function patchKey(p: ComponentPatch): string {
  return `${p.componentId}::${p.fieldPath || p.operation}`;
}

function fieldsOverlap(a: ComponentPatch, b: ComponentPatch): boolean {
  if (a.componentId !== b.componentId) return false;
  if (a.operation !== "set" || b.operation !== "set") {
    // structural ops on same component conflict
    return true;
  }
  if (!a.fieldPath || !b.fieldPath) return true;
  return (
    a.fieldPath === b.fieldPath ||
    a.fieldPath.startsWith(`${b.fieldPath}.`) ||
    b.fieldPath.startsWith(`${a.fieldPath}.`)
  );
}

/**
 * Optimistic concurrency: compare requested base version against latest.
 * Prefer merging non-overlapping component patches; reject unsafe overwrites.
 */
export function checkOptimisticConcurrency(input: {
  baseVersionId: string;
  currentVersionId: string;
  currentHash: string;
  baseDocument: WebsiteDocument;
  currentDocument: WebsiteDocument;
  proposedPatches: ComponentPatch[];
}): OccCheckResult {
  if (input.baseVersionId === input.currentVersionId) {
    return {
      stale: false,
      currentVersionId: input.currentVersionId,
      currentHash: input.currentHash,
    };
  }

  const manualDrift = diffComponentFields(
    input.baseDocument,
    input.currentDocument,
  );

  const conflictingFields: ConflictingField[] = [];
  const safePatches: ComponentPatch[] = [];

  for (const patch of input.proposedPatches) {
    const conflictWith = manualDrift.find((m) => fieldsOverlap(patch, m));
    if (conflictWith) {
      conflictingFields.push({
        componentId: patch.componentId,
        fieldPath: patch.fieldPath || patch.operation,
        baseValue: getField(
          input.baseDocument,
          patch.componentId,
          patch.fieldPath,
        ),
        currentValue: getField(
          input.currentDocument,
          patch.componentId,
          patch.fieldPath,
        ),
        proposedValue: patch.nextValue,
      });
      continue;
    }

    const currentVal = getField(
      input.currentDocument,
      patch.componentId,
      patch.fieldPath,
    );
    if (
      patch.operation === "set" &&
      canonicalJson(currentVal) === canonicalJson(patch.nextValue)
    ) {
      continue;
    }
    safePatches.push(patch);
  }

  const seen = new Set<string>();
  const uniqueConflicts = conflictingFields.filter((c) => {
    const k = `${c.componentId}::${c.fieldPath}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });

  return {
    stale: true,
    currentVersionId: input.currentVersionId,
    currentHash: input.currentHash,
    baseVersionId: input.baseVersionId,
    conflictingFields: uniqueConflicts,
    safePatches,
    blocked: uniqueConflicts.length > 0,
    reason:
      uniqueConflicts.length > 0
        ? "Conflicting fields detected against latest website state."
        : "Base version is stale but proposed patches do not overlap manual changes.",
  };
}

/** Detect simultaneous edits: two patch sets against the same base. */
export function detectSimultaneousConflicts(
  left: ComponentPatch[],
  right: ComponentPatch[],
): ConflictingField[] {
  const out: ConflictingField[] = [];
  for (const p of left) {
    const other = right.find((r) => fieldsOverlap(p, r));
    if (!other) continue;
    if (canonicalJson(p.nextValue) === canonicalJson(other.nextValue)) continue;
    out.push({
      componentId: p.componentId,
      fieldPath: p.fieldPath || p.operation,
      baseValue: p.previousValue,
      currentValue: p.nextValue,
      proposedValue: other.nextValue,
    });
  }
  return out;
}

export { patchKey };
