export type ChangeSource =
  | "elementor"
  | "ai"
  | "agency"
  | "system"
  | "conflict_resolution";

export type ComponentPatch = {
  componentId: string;
  /** Dot-path relative to component, e.g. "props.text" or "props" */
  fieldPath: string;
  previousValue?: unknown;
  nextValue: unknown;
  operation: "set" | "add_component" | "add_section" | "remove";
  sectionId?: string;
  pageId?: string;
  componentType?: string;
  /** Full component payload for add operations */
  component?: Record<string, unknown>;
  section?: Record<string, unknown>;
};

export type ConflictingField = {
  componentId: string;
  fieldPath: string;
  baseValue: unknown;
  currentValue: unknown;
  proposedValue: unknown;
};

export type OccCheckResult =
  | { stale: false; currentVersionId: string; currentHash: string }
  | {
      stale: true;
      currentVersionId: string;
      currentHash: string;
      baseVersionId: string;
      conflictingFields: ConflictingField[];
      safePatches: ComponentPatch[];
      blocked: boolean;
      reason?: string;
    };

export type EditorIdentity = {
  source: ChangeSource;
  userId?: string | null;
  wpUserId?: number | null;
  wpUserLogin?: string | null;
  provider?: string | null;
  model?: string | null;
  siteKey?: string | null;
};
