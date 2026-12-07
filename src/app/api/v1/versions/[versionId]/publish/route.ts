import { z } from "zod";
import { jsonError, jsonOk } from "@/lib/api/response";
import { requireAgencySession } from "@/lib/api/agencyGuard";
import { startPublish } from "@/services/publish/publishService";

type Params = { params: Promise<{ versionId: string }> };

const bodySchema = z.object({
  environment: z.enum(["staging", "production"]).default("production"),
  contentHash: z.string().min(16).max(128),
  idempotencyKey: z.string().min(8).max(200).optional(),
});

export async function POST(request: Request, { params }: Params) {
  try {
    const session = await requireAgencySession();
    const { versionId } = await params;
    const body = bodySchema.parse(await request.json());
    return jsonOk(
      await startPublish({
        versionId,
        contentHash: body.contentHash,
        environment: body.environment,
        actor: session,
        idempotencyKey: body.idempotencyKey,
      }),
      { status: 202 },
    );
  } catch (error) {
    return jsonError(error);
  }
}
