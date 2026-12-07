import { z } from "zod";
import { jsonError, jsonOk } from "@/lib/api/response";
import { requireAgencySession } from "@/lib/api/agencyGuard";
import { resolveSyncConflict } from "@/services/sync/syncService";

type Params = { params: Promise<{ conflictId: string }> };

const bodySchema = z.object({
  resolution: z.enum(["keep_manual", "accept_ai", "reject", "mixed"]),
  fieldResolutions: z
    .array(
      z.object({
        componentId: z.string(),
        fieldPath: z.string(),
        choice: z.enum(["manual", "ai"]),
      }),
    )
    .optional(),
});

export async function POST(request: Request, { params }: Params) {
  try {
    const session = await requireAgencySession();
    const { conflictId } = await params;
    const body = bodySchema.parse(await request.json());
    return jsonOk(
      await resolveSyncConflict({
        conflictId,
        resolution: body.resolution,
        fieldResolutions: body.fieldResolutions,
        actor: session,
      }),
    );
  } catch (error) {
    return jsonError(error);
  }
}
