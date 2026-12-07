import { jsonError, jsonOk } from "@/lib/api/response";
import { requireAgencySession } from "@/lib/api/agencyGuard";
import {
  createGenerationBodySchema,
  listGenerationsQuerySchema,
} from "@/lib/ai/generationSchemas";
import { getProjectById } from "@/services/clients/projectService";
import {
  listGenerationJobs,
  startGenerationJob,
} from "@/services/generation/generationService";

type Params = { params: Promise<{ projectId: string }> };

export async function GET(request: Request, { params }: Params) {
  try {
    await requireAgencySession();
    const { projectId } = await params;
    await getProjectById(projectId);
    const url = new URL(request.url);
    const query = listGenerationsQuerySchema.parse({
      status: url.searchParams.get("status") ?? undefined,
      page: url.searchParams.get("page") ?? undefined,
      pageSize: url.searchParams.get("pageSize") ?? undefined,
    });
    return jsonOk(
      await listGenerationJobs({
        projectId,
        status: query.status,
        page: query.page,
        pageSize: query.pageSize,
      }),
    );
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request, { params }: Params) {
  try {
    const session = await requireAgencySession();
    const { projectId } = await params;
    const project = await getProjectById(projectId);
    const body = createGenerationBodySchema.parse(await request.json());

    const result = await startGenerationJob({
      clientId: project.client_id,
      projectId,
      provider: body.provider,
      model: body.model,
      requirementVersionId: body.requirementVersionId,
      mode: body.mode,
      instructions: body.instructions,
      baseWebsiteVersionId: body.baseWebsiteVersionId,
      targetPageId: body.targetPageId,
      targetComponentId: body.targetComponentId,
      websiteId: body.websiteId,
      idempotencyKey: body.idempotencyKey,
      requestAlternatives: body.requestAlternatives,
      alternativeProviders: body.alternativeProviders,
      actor: session,
    });

    return jsonOk(result, { status: 202 });
  } catch (error) {
    return jsonError(error);
  }
}
