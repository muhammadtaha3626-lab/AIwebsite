import { jsonError, jsonOk } from "@/lib/api/response";
import { requireAgencySession } from "@/lib/api/agencyGuard";
import { verifyBackupIntegrity } from "@/services/backups/backupService";

type Ctx = { params: Promise<{ backupId: string }> };

export async function POST(_request: Request, ctx: Ctx) {
  try {
    const actor = await requireAgencySession();
    const { backupId } = await ctx.params;
    return jsonOk(await verifyBackupIntegrity({ backupId, actor }));
  } catch (error) {
    return jsonError(error);
  }
}
