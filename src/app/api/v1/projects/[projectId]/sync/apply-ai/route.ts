import { z } from "zod";
import { jsonError, jsonOk } from "@/lib/api/response";
import { requireAgencySession } from "@/lib/api/agencyGuard";
import { applyAiWebsiteRevision } from "@/services/sync/syncService";

type Params = { params: Promise<{ projectId: string }> };

const patchSchema = z.object({
  componentId: z.string().min(1),
  fieldPath: z.string(),
  previousValue: z.unknown().optional(),
  nextValue: z.unknown(),
  operation: z.enum(["set", "add_component", "add_section", "remove"]),
  sectionId: z.string().optional(),
  pageId: z.string().optional(),
  componentType: z.string().optional(),
  component: z.record(z.string(), z.unknown()).optional(),
  section: z.record(z.string(), z.unknown()).optional(),
});

const bodySchema = z.object({
  websiteId: z.string().uuid(),
  baseVersionId: z.string().uuid(),
  patches: z.array(patchSchema).optional(),
  proposedDocument: z.unknown().optional().nullable(),
  provider: z.string().optional().nullable(),
  model: z.string().optional().nullable(),
  idempotencyKey: z.string().min(8).max(200).optional(),
});

export async function POST(request: Request, { params }: Params) {
  try {
    const session = await requireAgencySession();
    const { projectId } = await params;
    const body = bodySchema.parse(await request.json());
    const result = await applyAiWebsiteRevision({
      projectId,
      websiteId: body.websiteId,
      baseVersionId: body.baseVersionId,
      patches: body.patches,
      proposedDocument: body.proposedDocument as never,
      provider: body.provider,
      model: body.model,
      actor: session,
      idempotencyKey: body.idempotencyKey,
    });
    return jsonOk(result, { status: 202 });
  } catch (error) {
    return jsonError(error);
  }
}
