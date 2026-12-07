import { z } from "zod";
import { jsonError, jsonOk } from "@/lib/api/response";
import { requireAgencySession } from "@/lib/api/agencyGuard";
import { listReviewQueue } from "@/services/transcripts/reviewQueueService";

const querySchema = z.object({
  status: z.enum(["open", "resolved", "dismissed"]).optional().default("open"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export async function GET(request: Request) {
  try {
    await requireAgencySession();
    const url = new URL(request.url);
    const query = querySchema.parse({
      status: url.searchParams.get("status") ?? undefined,
      page: url.searchParams.get("page") ?? undefined,
      pageSize: url.searchParams.get("pageSize") ?? undefined,
    });
    return jsonOk(await listReviewQueue(query));
  } catch (error) {
    return jsonError(error);
  }
}
