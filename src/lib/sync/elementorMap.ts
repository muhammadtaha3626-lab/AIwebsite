import { isSupportedComponentType } from "@/lib/website-schema/registry";
import type { WebsiteDocument } from "@/lib/website-schema/schema";
import { canonicalJson } from "@/lib/website-schema/contentHash";
import type { ComponentPatch } from "./types";

type ElementorNode = {
  id?: string;
  elType?: string;
  widgetType?: string;
  settings?: Record<string, unknown>;
  elements?: ElementorNode[];
};

export type ElementorMapResult = {
  patches: ComponentPatch[];
  supportedComponentIds: string[];
  unsupportedPreserved: boolean;
  blockedDestructive: boolean;
  blockReasons: string[];
  mappedCount: number;
};

function walk(
  nodes: ElementorNode[],
  visit: (node: ElementorNode) => void,
): void {
  for (const node of nodes) {
    visit(node);
    if (Array.isArray(node.elements)) walk(node.elements, visit);
  }
}

/**
 * Map supported Elementor widget changes back to shared website JSON patches.
 * Only validated supported components with stable `aiwp_platform_id`.
 * Unsupported native Elementor data is preserved in the Elementor export blob —
 * never claimed as universally bidirectional.
 */
export function mapElementorExportToPatches(input: {
  websiteJson: WebsiteDocument;
  elementorData: unknown;
  platformIdMap?: Record<string, string>;
}): ElementorMapResult {
  const blockReasons: string[] = [];
  const patches: ComponentPatch[] = [];
  const supportedComponentIds: string[] = [];
  let mappedCount = 0;
  let sawUnsupportedWithoutId = false;

  const roots = Array.isArray(input.elementorData)
    ? (input.elementorData as ElementorNode[])
    : Array.isArray((input.elementorData as { elements?: unknown })?.elements)
      ? ((input.elementorData as { elements: ElementorNode[] }).elements)
      : null;

  if (!roots) {
    return {
      patches: [],
      supportedComponentIds: [],
      unsupportedPreserved: true,
      blockedDestructive: true,
      blockReasons: [
        "Elementor export missing elements array; refusing destructive full replace.",
      ],
      mappedCount: 0,
    };
  }

  const byId = new Map(input.websiteJson.components.map((c) => [c.id, c]));

  walk(roots, (node) => {
    const settings = node.settings ?? {};
    const platformId =
      typeof settings.aiwp_platform_id === "string"
        ? settings.aiwp_platform_id
        : null;

    if (!platformId) {
      // Native Elementor widgets without platform IDs are unsupported for reverse sync
      if (node.widgetType || node.elType === "widget") {
        sawUnsupportedWithoutId = true;
      }
      return;
    }

    const existing = byId.get(platformId);
    const widgetType = String(node.widgetType ?? node.elType ?? "");

    if (!existing) {
      // New Elementor widgets with platform IDs are rare; only map known Free types
      if (widgetType === "heading" && isSupportedComponentType("heading")) {
        patches.push({
          componentId: platformId,
          fieldPath: "",
          operation: "add_component",
          componentType: "heading",
          nextValue: null,
          component: {
            id: platformId,
            type: "heading",
            props: {
              text: String(settings.title ?? settings.editor ?? ""),
              level:
                Number(
                  String(settings.header_size ?? "2").replace(/\D/g, "") || 2,
                ) || 2,
            },
            styles: {},
            childrenIds: [],
            meta: { source: "elementor" },
          },
        });
        supportedComponentIds.push(platformId);
        mappedCount++;
      }
      return;
    }

    if (!isSupportedComponentType(existing.type)) {
      blockReasons.push(
        `Component ${platformId} type "${existing.type}" is not in the supported sync registry.`,
      );
      return;
    }

    supportedComponentIds.push(platformId);

    if (existing.type === "heading" || widgetType === "heading") {
      const nextText = String(settings.title ?? settings.editor ?? "");
      const prevText = String(
        (existing.props as Record<string, unknown>).text ?? "",
      );
      if (nextText && canonicalJson(nextText) !== canonicalJson(prevText)) {
        patches.push({
          componentId: platformId,
          fieldPath: "props.text",
          previousValue: prevText,
          nextValue: nextText,
          operation: "set",
          componentType: existing.type,
        });
        mappedCount++;
      }
      return;
    }

    if (existing.type === "text" || widgetType === "text-editor") {
      const nextText = String(settings.editor ?? "");
      const prevText = String(
        (existing.props as Record<string, unknown>).text ??
          (existing.props as Record<string, unknown>).html ??
          "",
      );
      if (nextText && canonicalJson(nextText) !== canonicalJson(prevText)) {
        patches.push({
          componentId: platformId,
          fieldPath: "props.text",
          previousValue: prevText,
          nextValue: nextText,
          operation: "set",
          componentType: existing.type,
        });
        mappedCount++;
      }
      return;
    }

    if (existing.type === "button" || widgetType === "button") {
      const nextText = String(settings.text ?? "");
      const prevText = String(
        (existing.props as Record<string, unknown>).text ?? "",
      );
      if (nextText && canonicalJson(nextText) !== canonicalJson(prevText)) {
        patches.push({
          componentId: platformId,
          fieldPath: "props.text",
          previousValue: prevText,
          nextValue: nextText,
          operation: "set",
          componentType: existing.type,
        });
        mappedCount++;
      }
      const link = settings.link;
      if (link && typeof link === "object" && "url" in (link as object)) {
        const nextUrl = String((link as { url?: string }).url ?? "");
        const prevUrl = String(
          (existing.props as Record<string, unknown>).url ?? "",
        );
        if (nextUrl && nextUrl !== prevUrl) {
          patches.push({
            componentId: platformId,
            fieldPath: "props.url",
            previousValue: prevUrl,
            nextValue: nextUrl,
            operation: "set",
            componentType: existing.type,
          });
          mappedCount++;
        }
      }
      return;
    }

    // Composites (hero, testimonials, services, cta): map nested heading title when present
    if (
      ["hero", "testimonials", "services", "cta", "container"].includes(
        existing.type,
      )
    ) {
      const title = settings.title ?? settings.heading_title;
      if (typeof title === "string" && title.length > 0) {
        const prev = String(
          (existing.props as Record<string, unknown>).heading ??
            (existing.props as Record<string, unknown>).title ??
            "",
        );
        if (title !== prev) {
          patches.push({
            componentId: platformId,
            fieldPath: "props.heading",
            previousValue: prev,
            nextValue: title,
            operation: "set",
            componentType: existing.type,
          });
          mappedCount++;
        }
      }
    }
  });

  // Destructive: if website has supported components that vanished from Elementor
  // without platform IDs present at all, block wipe.
  const platformIdsSeen = new Set(supportedComponentIds);
  const missingSupported = input.websiteJson.components.filter(
    (c) =>
      isSupportedComponentType(c.type) &&
      !platformIdsSeen.has(c.id) &&
      // Only flag if Elementor export had zero platform IDs (likely corrupt/wipe)
      supportedComponentIds.length === 0 &&
      input.websiteJson.components.length > 0,
  );

  const blockedDestructive =
    missingSupported.length > 0 && sawUnsupportedWithoutId === false
      ? false
      : missingSupported.length === input.websiteJson.components.length &&
        input.websiteJson.components.length > 0;

  if (blockedDestructive) {
    blockReasons.push(
      "Refusing destructive update: supported platform components missing from Elementor export and cannot be safely preserved.",
    );
  }

  return {
    patches,
    supportedComponentIds: Array.from(new Set(supportedComponentIds)),
    unsupportedPreserved: true,
    blockedDestructive,
    blockReasons,
    mappedCount,
  };
}

/**
 * Build Elementor-shaped export stub from website JSON for tests / offline sync.
 * Not a claim of universal Elementor compatibility.
 */
export function buildSupportedElementorExport(
  doc: WebsiteDocument,
): ElementorNode[] {
  return doc.components
    .filter((c) => isSupportedComponentType(c.type))
    .map((c) => {
      const props = c.props as Record<string, unknown>;
      if (c.type === "heading") {
        return {
          id: `el_${c.id}`,
          elType: "widget",
          widgetType: "heading",
          settings: {
            aiwp_platform_id: c.id,
            title: String(props.text ?? ""),
          },
          elements: [],
        };
      }
      if (c.type === "text") {
        return {
          id: `el_${c.id}`,
          elType: "widget",
          widgetType: "text-editor",
          settings: {
            aiwp_platform_id: c.id,
            editor: String(props.text ?? props.html ?? ""),
          },
          elements: [],
        };
      }
      if (c.type === "testimonials") {
        return {
          id: `el_${c.id}`,
          elType: "container",
          settings: {
            aiwp_platform_id: c.id,
            aiwp_composite: "testimonials",
            title: String(props.heading ?? props.title ?? "Testimonials"),
          },
          elements: [],
        };
      }
      return {
        id: `el_${c.id}`,
        elType: "container",
        settings: { aiwp_platform_id: c.id },
        elements: [],
      };
    });
}
