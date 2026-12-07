import { z } from "zod";
import { jsonError, jsonOk } from "@/lib/api/response";
import { AppError } from "@/lib/errors";
import { getSessionUser } from "@/lib/auth/session";
import { isAgencyRole } from "@/lib/auth/roles";
import { triggerWorkflowAsync } from "@/services/n8n/n8nIntegrationService";
import { isN8nConfigured } from "@/lib/n8n/config";

const bodySchema = z.object({
  eventType: z.string().min(1),
  idempotencyKey: z.string().min(8),
  clientId: z.string().uuid().nullable().optional(),
  projectId: z.string().uuid().nullable().optional(),
  jobId: z.string().uuid().nullable().optional(),
  workflowPath: z.string().min(1).optional(),
  payload: z.record(z.string(), z.unknown()).default({}),
});

/**
 * Agency-authenticated async trigger.
 * Returns immediately after accepting the job — does not wait for AI/long work.
 */
export async function POST(request: Request) {
  try {
    if (!isN8nConfigured()) {
      throw new AppError("NOT_CONFIGURED", "n8n integration is not_configured.");
    }

    const session = await getSessionUser();
    if (!session || !isAgencyRole(session.role)) {
      throw new AppError("FORBIDDEN", "Agency role required to trigger workflows.");
    }

    const body = bodySchema.parse(await request.json());
    const result = await triggerWorkflowAsync({
      eventType: body.eventType,
      idempotencyKey: body.idempotencyKey,
      clientId: body.clientId,
      projectId: body.projectId,
      jobId: body.jobId,
      workflowPath: body.workflowPath,
      payload: body.payload,
    });

    return jsonOk(result, { status: 202 });
  } catch (error) {
    return jsonError(error);
  }
}
