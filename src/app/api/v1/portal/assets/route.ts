import { jsonError, jsonOk } from "@/lib/api/response";
import { requirePortalSession } from "@/lib/api/portalGuard";
import { AppError } from "@/lib/errors";
import {
  listPortalAssets,
  uploadPortalAsset,
} from "@/services/portal/portalService";

export async function GET() {
  try {
    const session = await requirePortalSession();
    return jsonOk({ items: await listPortalAssets(session) });
  } catch (error) {
    return jsonError(error);
  }
}

/**
 * Client brand asset upload via n8n → Drive.
 * Never exposes Drive credentials or unrestricted folder links.
 */
export async function POST(request: Request) {
  try {
    const session = await requirePortalSession();
    const kind =
      request.headers.get("x-aiwp-asset-kind") ??
      new URL(request.url).searchParams.get("kind");
    const fileName =
      request.headers.get("x-aiwp-file-name") ??
      new URL(request.url).searchParams.get("fileName");
    if (!kind || !fileName) {
      throw new AppError("BAD_REQUEST", "kind and fileName are required.");
    }

    const result = await uploadPortalAsset({
      session,
      kind,
      fileName,
      mimeType:
        request.headers.get("x-aiwp-mime-type") ??
        request.headers.get("content-type"),
      sizeBytes: request.headers.get("content-length")
        ? Number(request.headers.get("content-length"))
        : null,
      projectId:
        request.headers.get("x-aiwp-project-id") ??
        new URL(request.url).searchParams.get("projectId"),
      body: request.body,
      contentType: request.headers.get("content-type"),
      contentLength: request.headers.get("content-length"),
    });

    return jsonOk(result, { status: 202 });
  } catch (error) {
    return jsonError(error);
  }
}
