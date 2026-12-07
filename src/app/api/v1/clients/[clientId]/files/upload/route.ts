import { jsonError, jsonOk } from "@/lib/api/response";
import { requireAgencySession } from "@/lib/api/agencyGuard";
import { uploadMetaSchema } from "@/lib/drive/schemas";
import { streamUploadToN8n } from "@/services/drive/driveFileService";

type Params = { params: Promise<{ clientId: string }> };

/**
 * Streams multipart/raw body to n8n. Metadata via query/headers — body is not buffered.
 * Headers: x-aiwp-file-name, x-aiwp-folder-key, optional x-aiwp-mime-type, x-aiwp-project-id
 */
export async function POST(request: Request, { params }: Params) {
  try {
    const session = await requireAgencySession();
    const { clientId } = await params;

    const meta = uploadMetaSchema.parse({
      fileName:
        request.headers.get("x-aiwp-file-name") ??
        new URL(request.url).searchParams.get("fileName"),
      mimeType:
        request.headers.get("x-aiwp-mime-type") ??
        request.headers.get("content-type") ??
        undefined,
      sizeBytes: request.headers.get("content-length") ?? undefined,
      folderKey:
        request.headers.get("x-aiwp-folder-key") ??
        new URL(request.url).searchParams.get("folderKey") ??
        undefined,
      projectId:
        request.headers.get("x-aiwp-project-id") ??
        new URL(request.url).searchParams.get("projectId") ??
        undefined,
      purpose:
        request.headers.get("x-aiwp-purpose") ??
        new URL(request.url).searchParams.get("purpose") ??
        undefined,
      versionRef:
        request.headers.get("x-aiwp-version-ref") ??
        new URL(request.url).searchParams.get("versionRef") ??
        undefined,
    });

    const result = await streamUploadToN8n({
      clientId,
      actor: session,
      fileName: meta.fileName,
      mimeType: meta.mimeType,
      sizeBytes: meta.sizeBytes,
      folderKey: meta.folderKey,
      projectId: meta.projectId,
      purpose: meta.purpose,
      versionRef: meta.versionRef,
      body: request.body,
      contentType: request.headers.get("content-type"),
      contentLength: request.headers.get("content-length"),
    });

    return jsonOk(result, { status: 202 });
  } catch (error) {
    return jsonError(error);
  }
}
