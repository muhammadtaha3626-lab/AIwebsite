export type ConceptRecord = {
  id: string;
  clientId: string;
  projectId: string | null;
  title: string | null;
  clientEmail: string | null;
  prototypeHtml: string | null;
  designSpec: unknown;
};

export type ExportAsset = {
  url: string;
  base64: string | null;
  contentType: string | null;
};

export type ExportPage = {
  id: string;
  name: string;
  html: string;
  css: string;
  assets: ExportAsset[];
};

export type ViewportOption = {
  id: "desktop" | "tablet" | "mobile";
  label: string;
  width: number;
};
