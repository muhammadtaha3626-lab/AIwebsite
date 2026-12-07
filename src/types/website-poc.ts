export type PocComponentType =
  | "container"
  | "heading"
  | "text"
  | "image"
  | "button";

export type PocComponent = {
  id: string;
  type: PocComponentType;
  props?: Record<string, unknown>;
  styles?: Record<string, unknown>;
  children?: PocComponent[];
};

export type PocAsset = {
  id: string;
  kind: "image";
  url: string;
  alt?: string;
};

export type PocPage = {
  id: string;
  title: string;
  slug: string;
  root: PocComponent;
};

export type PocWebsiteDocument = {
  schemaVersion: "0.1.0-poc";
  site: {
    id: string;
    name: string;
    locale?: string;
    pages: PocPage[];
  };
  assets?: PocAsset[];
  warnings?: string[];
  unsupportedComponents?: Array<{
    id: string;
    type: string;
    reason: string;
  }>;
};

export const POC_SUPPORTED_TYPES: readonly PocComponentType[] = [
  "container",
  "heading",
  "text",
  "image",
  "button",
] as const;
