import { z } from "zod";
import { jsonError, jsonOk } from "@/lib/api/response";
import { requireAgencySession } from "@/lib/api/agencyGuard";
import {
  listRecoveryRequests,
  requestRecovery,
} from "@/services/backups/backupService";

const recoverySchema = z.object({
  backupId: z.string().uuid(),
  environment: z.enum(["disposable", "staging", "production"]).default("disposable"),
  notes: z.string().max(2000).nullable().optional(),
});

export async function GET() {
  try {
    await requireAgencySession();
    return jsonOk(await listRecoveryRequests());
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const actor = await requireAgencySession();
    const body = recoverySchema.parse(await request.json());
    return jsonOk(
      await requestRecovery({
        backupId: body.backupId,
        environment: body.environment,
        notes: body.notes,
        actor,
      }),
    );
  } catch (error) {
    return jsonError(error);
  }
}
