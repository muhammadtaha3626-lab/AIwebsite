import { jsonError, jsonOk } from "@/lib/api/response";
import { requireAgencySession } from "@/lib/api/agencyGuard";
import { getTranscript } from "@/services/transcripts/transcriptService";
import { createDownloadGrant } from "@/services/drive/driveFileService";

type Params = { params: Promise<{ transcriptId: string }> };

export async function GET(_request: Request, { params }: Params) {
  try {
    const session = await requireAgencySession();
    const { transcriptId } = await params;
    const transcript = await getTranscript(transcriptId);

    let downloadGrant: { downloadPath: string; expiresAt: string } | null =
      null;

    if (transcript.client_file_id && transcript.client_id) {
      try {
        const grant = await createDownloadGrant({
          clientId: transcript.client_id,
          clientFileId: transcript.client_file_id,
          actor: session,
        });
        downloadGrant = {
          downloadPath: grant.downloadPath,
          expiresAt: grant.expiresAt,
        };
      } catch {
        downloadGrant = null;
      }
    }

    return jsonOk({
      transcript,
      preview: transcript.extracted_text_preview,
      downloadGrant,
      originalPreserved: transcript.original_preserved,
    });
  } catch (error) {
    return jsonError(error);
  }
}
