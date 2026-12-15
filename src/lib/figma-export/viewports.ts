import type { ViewportOption } from "./types";

/** Widths the plugin uses to render responsive CSS before measuring layout. */
export const FIGMA_VIEWPORTS: ViewportOption[] = [
  { id: "desktop", label: "Desktop", width: 1440 },
  { id: "tablet", label: "Tablet", width: 768 },
  { id: "mobile", label: "Mobile", width: 390 },
];
