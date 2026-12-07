import { canonicalJson } from "@/lib/website-schema/contentHash";
import { isSupportedComponentType } from "@/lib/website-schema/registry";
import type { WebsiteComponent, WebsiteDocument } from "@/lib/website-schema/schema";
import type { ComponentPatch } from "./types";

function cloneDoc(doc: WebsiteDocument): WebsiteDocument {
  return structuredClone(doc);
}

function getByPath(obj: unknown, path: string): unknown {
  const parts = path.split(".");
  let cur: unknown = obj;
  for (const p of parts) {
    if (cur == null || typeof cur !== "object") return undefined;
    cur = (cur as Record<string, unknown>)[p];
  }
  return cur;
}

function setByPath(obj: Record<string, unknown>, path: string, value: unknown): void {
  const parts = path.split(".");
  let cur: Record<string, unknown> = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    const key = parts[i]!;
    const next = cur[key];
    if (next == null || typeof next !== "object" || Array.isArray(next)) {
      cur[key] = {};
    }
    cur = cur[key] as Record<string, unknown>;
  }
  cur[parts[parts.length - 1]!] = value;
}

/**
 * Apply validated component-level patches. Prefer this over full replacement.
 * Preserves stable component IDs. Rejects unsupported component types on add.
 */
export function applyComponentPatches(
  base: WebsiteDocument,
  patches: ComponentPatch[],
): {
  document: WebsiteDocument;
  applied: ComponentPatch[];
  blocked: string[];
} {
  const document = cloneDoc(base);
  const applied: ComponentPatch[] = [];
  const blocked: string[] = [];

  for (const patch of patches) {
    if (patch.operation === "add_component") {
      const type = patch.componentType ?? (patch.component?.type as string | undefined);
      if (!type || !isSupportedComponentType(type)) {
        blocked.push(
          `Cannot add unsupported component type "${type ?? "unknown"}" (${patch.componentId}).`,
        );
        continue;
      }
      if (document.components.some((c) => c.id === patch.componentId)) {
        blocked.push(`Component ${patch.componentId} already exists.`);
        continue;
      }
      const component = (patch.component ?? {
        id: patch.componentId,
        type,
        props: {},
        styles: {},
        childrenIds: [],
        meta: { source: "ai" },
      }) as WebsiteComponent;
      if (component.id !== patch.componentId) {
        component.id = patch.componentId;
      }
      document.components.push(component);
      if (patch.sectionId) {
        const section = document.sections.find((s) => s.id === patch.sectionId);
        if (section && !section.componentIds.includes(patch.componentId)) {
          section.componentIds.push(patch.componentId);
        }
      }
      applied.push(patch);
      continue;
    }

    if (patch.operation === "add_section") {
      if (document.sections.some((s) => s.id === (patch.section?.id as string))) {
        blocked.push(`Section ${String(patch.section?.id)} already exists.`);
        continue;
      }
      const section = patch.section as WebsiteDocument["sections"][number] | undefined;
      if (!section?.id || !section.pageId) {
        blocked.push("add_section requires section.id and section.pageId.");
        continue;
      }
      document.sections.push(section);
      const page = document.pages.find((p) => p.id === section.pageId);
      if (page && !page.sectionIds.includes(section.id)) {
        page.sectionIds.push(section.id);
      }
      if (patch.component) {
        const type = String(patch.component.type ?? "");
        if (!isSupportedComponentType(type)) {
          blocked.push(`Section component type "${type}" unsupported.`);
          continue;
        }
        const cmp = patch.component as WebsiteComponent;
        if (!document.components.some((c) => c.id === cmp.id)) {
          document.components.push(cmp);
        }
        if (!section.componentIds.includes(cmp.id)) {
          section.componentIds.push(cmp.id);
        }
      }
      applied.push(patch);
      continue;
    }

    if (patch.operation === "remove") {
      document.components = document.components.filter(
        (c) => c.id !== patch.componentId,
      );
      for (const section of document.sections) {
        section.componentIds = section.componentIds.filter(
          (id) => id !== patch.componentId,
        );
      }
      applied.push(patch);
      continue;
    }

    // set
    const idx = document.components.findIndex((c) => c.id === patch.componentId);
    if (idx < 0) {
      blocked.push(`Component ${patch.componentId} not found for set.`);
      continue;
    }
    const component = document.components[idx]! as unknown as Record<string, unknown>;
    setByPath(component, patch.fieldPath, patch.nextValue);
    if (
      component.meta &&
      typeof component.meta === "object" &&
      !Array.isArray(component.meta)
    ) {
      (component.meta as Record<string, unknown>).source =
        (component.meta as Record<string, unknown>).source ?? "ai";
    }
    applied.push(patch);
  }

  return { document, applied, blocked };
}

export function diffComponentFields(
  base: WebsiteDocument,
  current: WebsiteDocument,
  componentIds?: string[],
): ComponentPatch[] {
  const patches: ComponentPatch[] = [];
  const baseMap = new Map(base.components.map((c) => [c.id, c]));
  const currentMap = new Map(current.components.map((c) => [c.id, c]));
  const ids =
    componentIds ??
    Array.from(new Set([...baseMap.keys(), ...currentMap.keys()]));

  for (const id of ids) {
    const a = baseMap.get(id);
    const b = currentMap.get(id);
    if (!a && b) {
      patches.push({
        componentId: id,
        fieldPath: "",
        nextValue: b,
        operation: "add_component",
        componentType: b.type,
        component: b as unknown as Record<string, unknown>,
      });
      continue;
    }
    if (a && !b) {
      patches.push({
        componentId: id,
        fieldPath: "",
        nextValue: null,
        previousValue: a,
        operation: "remove",
      });
      continue;
    }
    if (!a || !b) continue;

    for (const fieldPath of ["props", "styles", "type", "childrenIds"] as const) {
      const prev = getByPath(a, fieldPath);
      const next = getByPath(b, fieldPath);
      if (canonicalJson(prev) !== canonicalJson(next)) {
        if (fieldPath === "props" && typeof prev === "object" && typeof next === "object") {
          const prevObj = (prev ?? {}) as Record<string, unknown>;
          const nextObj = (next ?? {}) as Record<string, unknown>;
          const keys = new Set([...Object.keys(prevObj), ...Object.keys(nextObj)]);
          for (const key of keys) {
            if (canonicalJson(prevObj[key]) !== canonicalJson(nextObj[key])) {
              patches.push({
                componentId: id,
                fieldPath: `props.${key}`,
                previousValue: prevObj[key],
                nextValue: nextObj[key],
                operation: "set",
                componentType: b.type,
              });
            }
          }
        } else {
          patches.push({
            componentId: id,
            fieldPath,
            previousValue: prev,
            nextValue: next,
            operation: "set",
            componentType: b.type,
          });
        }
      }
    }
  }

  return patches;
}

export function changedFieldSummaries(patches: ComponentPatch[]): Array<{
  componentId: string;
  fieldPath: string;
  operation: string;
}> {
  return patches.map((p) => ({
    componentId: p.componentId,
    fieldPath: p.fieldPath,
    operation: p.operation,
  }));
}
