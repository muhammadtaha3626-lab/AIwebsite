import { z } from "zod";
import { AppError } from "@/lib/errors";
import { jsonError, jsonOk } from "@/lib/api/response";
import { requireAgencySession } from "@/lib/api/agencyGuard";
import { BACKUP_TYPES } from "@/lib/backups/types";
import {
  getBackupsDashboardBundle,
  startBackup,
  startSupabaseDatabaseBackup,
} from "@/services/backups/backupService";

const startSchema = z.object({
  websiteId: z.string().uuid().optional(),
  backupType: z.enum(BACKUP_TYPES).default("website_json"),
  scheduleId: z.string().uuid().optional().nullable(),
  scope: z.enum(["website", "supabase_database"]).default("website"),
});

export async function GET() {
  try {
    await requireAgencySession();
    return jsonOk(await getBackupsDashboardBundle());
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const actor = await requireAgencySession();
    const body = startSchema.parse(await request.json());
    if (
      body.scope === "supabase_database" ||
      body.backupType === "supabase_database"
    ) {
      return jsonOk(await startSupabaseDatabaseBackup({ actor }));
    }
    if (!body.websiteId) {
      throw new AppError("BAD_REQUEST", "websiteId is required for website backups.");
    }
    return jsonOk(
      await startBackup({
        websiteId: body.websiteId,
        backupType: body.backupType,
        scheduleId: body.scheduleId,
        actor,
      }),
    );
  } catch (error) {
    return jsonError(error);
  }
}
