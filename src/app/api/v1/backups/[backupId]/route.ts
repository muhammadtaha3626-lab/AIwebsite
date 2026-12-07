import { jsonError, jsonOk } from "@/lib/api/response";
import { requireAgencySession } from "@/lib/api/agencyGuard";
import {
  attemptDeleteBackup,
  getBackup,
} from "@/services/backups/backupService";

type Ctx = { params: Promise<{ backupId: string }> };

export async function GET(_request: Request, ctx: Ctx) {
  try {
    await requireAgencySession();
    const { backupId } = await ctx.params;
    return jsonOk(await getBackup(backupId));
  } catch (error) {
    return jsonError(error);
  }
}

export async function DELETE(_request: Request, ctx: Ctx) {
  try {
    const actor = await requireAgencySession();
    const { backupId } = await ctx.params;
    return jsonOk(await attemptDeleteBackup({ backupId, actor }));
  } catch (error) {
    return jsonError(error);
  }
}
