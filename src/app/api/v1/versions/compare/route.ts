import { jsonError, jsonOk } from "@/lib/api/response";
import { requireAgencySession } from "@/lib/api/agencyGuard";
import { compareVersions } from "@/services/versions/versionService";
import { z } from "zod";

const querySchema = z.object({
  left: z.string().uuid(),
  right: z.string().uuid(),
});

export async function GET(request: Request) {
  try {
    await requireAgencySession();
    const url = new URL(request.url);
    const query = querySchema.parse({
      left: url.searchParams.get("left"),
      right: url.searchParams.get("right"),
    });
    return jsonOk(
      await compareVersions({
        leftVersionId: query.left,
        rightVersionId: query.right,
      }),
    );
  } catch (error) {
    return jsonError(error);
  }
}
