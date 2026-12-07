import { z } from "zod";
import { jsonError, jsonOk } from "@/lib/api/response";
import {
  requireAgencyAdminSession,
  requireAgencySession,
} from "@/lib/api/agencyGuard";
import { BACKUP_TYPES } from "@/lib/backups/types";
import {
  listSchedules,
  upsertSchedule,
} from "@/services/backups/backupService";

const scheduleSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().min(1).max(200),
  clientId: z.string().uuid().nullable().optional(),
  projectId: z.string().uuid().nullable().optional(),
  websiteId: z.string().uuid().nullable().optional(),
  backupTypes: z.array(z.enum(BACKUP_TYPES)).min(1),
  cronExpression: z.string().min(1).max(100),
  timezone: z.string().min(1).max(64).optional(),
  enabled: z.boolean().optional(),
});

export async function GET() {
  try {
    await requireAgencySession();
    return jsonOk(await listSchedules());
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const actor = await requireAgencyAdminSession();
    const body = scheduleSchema.parse(await request.json());
    return jsonOk(
      await upsertSchedule({
        id: body.id,
        name: body.name,
        clientId: body.clientId,
        projectId: body.projectId,
        websiteId: body.websiteId,
        backupTypes: body.backupTypes,
        cronExpression: body.cronExpression,
        timezone: body.timezone,
        enabled: body.enabled,
        actor,
      }),
    );
  } catch (error) {
    return jsonError(error);
  }
}
