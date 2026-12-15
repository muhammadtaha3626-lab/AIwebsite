import { AppError } from "@/lib/errors";
import { attachImageData, type FetchedImage } from "./images";
import { buildExportPages } from "./pages";
import {
  EXPORT_TOKEN_TTL_MS,
  signExportToken,
  verifyExportToken,
} from "./token";
import type { ConceptRecord, ExportPage } from "./types";
import { FIGMA_VIEWPORTS } from "./viewports";

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function projectNameOf(concept: ConceptRecord): string {
  const title = concept.title?.trim();
  if (title) return title.slice(0, 80);
  if (concept.clientEmail?.trim()) return `${concept.clientEmail.trim()} website`.slice(0, 80);
  return "Website design";
}

export function authorizeExport(input: {
  userId: string | null;
  concept: ConceptRecord | null;
  allowed: boolean;
}): ConceptRecord {
  if (!input.userId) {
    throw new AppError("UNAUTHORIZED", "Authentication required.");
  }
  if (!input.concept) {
    throw new AppError("NOT_FOUND", "Design not found or you do not have access.");
  }
  if (!input.allowed) {
    throw new AppError("FORBIDDEN", "You do not have access to this project.");
  }
  return input.concept;
}

export function createExport(input: {
  concept: ConceptRecord;
  userId: string;
  secret: string;
  now?: number;
  appOrigin: string;
}) {
  if (!UUID.test(input.concept.id)) {
    throw new AppError("BAD_REQUEST", "A valid design id is required.");
  }
  const now = input.now ?? Date.now();
  const built = buildExportPages({
    title: input.concept.title,
    prototypeHtml: input.concept.prototypeHtml,
    designSpec: input.concept.designSpec,
  });
  if (!built.pages.length) {
    throw new AppError(
      "BAD_REQUEST",
      built.warnings[0] || "This design has no HTML to export.",
    );
  }
  const exp = now + EXPORT_TOKEN_TTL_MS;
  const exportToken = signExportToken(
    { v: 1, conceptId: input.concept.id, exp, uid: input.userId },
    input.secret,
  );
  return {
    projectId: input.concept.projectId || input.concept.id,
    projectName: projectNameOf(input.concept),
    exportToken,
    expiresAt: new Date(exp).toISOString(),
    appOrigin: input.appOrigin,
    warnings: built.warnings,
    pages: built.pages.map((page) => ({ id: page.id, name: page.name })),
    instructions: [
      "In Figma, open Plugins → Development → Import plugin from manifest.",
      "Choose manifest.json in the AI Website Importer project, then run AI Website Importer.",
      "Paste the app URL and this export token. The token expires in 15 minutes. If Figma blocks the request, add that exact origin to the AI Website Importer manifest.json networkAccess.allowedDomains and re-import the manifest.",
      "Select pages and a desktop, tablet, or mobile viewport, then import. Existing frames are left unchanged.",
    ],
  };
}

export async function readExport(input: {
  token: string;
  secret: string;
  now?: number;
  load: (conceptId: string) => Promise<ConceptRecord | null>;
  fetchImage?: (url: string) => Promise<FetchedImage | null>;
}): Promise<{
  projectId: string;
  projectName: string;
  expiresAt: string;
  warnings: string[];
  viewports: typeof FIGMA_VIEWPORTS;
  pages: ExportPage[];
}> {
  const payload = verifyExportToken(input.token, input.secret, input.now);
  const concept = await input.load(payload.conceptId);
  if (!concept || concept.id !== payload.conceptId) {
    throw new AppError("NOT_FOUND", "Export expired or the design no longer exists.");
  }
  const built = buildExportPages({
    title: concept.title,
    prototypeHtml: concept.prototypeHtml,
    designSpec: concept.designSpec,
  });
  if (!built.pages.length) {
    throw new AppError(
      "BAD_REQUEST",
      built.warnings[0] || "This design has no HTML to export.",
    );
  }
  const warnings = [...built.warnings];
  const pages = await attachImageData(
    built.pages,
    input.fetchImage ?? (async () => null),
    warnings,
  );
  return {
    projectId: concept.projectId || concept.id,
    projectName: projectNameOf(concept),
    expiresAt: new Date(payload.exp).toISOString(),
    warnings,
    viewports: FIGMA_VIEWPORTS,
    pages,
  };
}
