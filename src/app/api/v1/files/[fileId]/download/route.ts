import { jsonError } from "@/lib/api/response";
import { AppError } from "@/lib/errors";
import { streamAuthorizedDownload } from "@/services/drive/driveFileService";

type Params = { params: Promise<{ fileId: string }> };

/** Tokenised download — streams from n8n; never loads entire file into memory. */
export async function GET(request: Request, { params }: Params) {
  try {
    const { fileId } = await params;
    const token = new URL(request.url).searchParams.get("token");
    if (!token) {
      throw new AppError("UNAUTHORIZED", "Download token required.");
    }

    const streamed = await streamAuthorizedDownload({
      clientFileId: fileId,
      token,
    });

    const headers = new Headers();
    headers.set("content-type", streamed.contentType);
    headers.set(
      "content-disposition",
      `attachment; filename="${streamed.fileName.replace(/"/g, "")}"`,
    );
    if (streamed.contentLength) {
      headers.set("content-length", streamed.contentLength);
    }
    headers.set("cache-control", "no-store");

    return new Response(streamed.body, { status: 200, headers });
  } catch (error) {
    return jsonError(error);
  }
}
