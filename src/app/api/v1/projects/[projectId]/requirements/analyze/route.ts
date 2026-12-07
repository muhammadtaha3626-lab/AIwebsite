import { jsonError, jsonOk } from "@/lib/api/response";
import { requireAgencySession } from "@/lib/api/agencyGuard";
import { analyzeRequirementsBodySchema } from "@/lib/requirements/schemas";
import { startRequirementAnalysis } from "@/services/requirements/requirementService";
import { getProjectById } from "@/services/clients/projectService";

type Params = { params: Promise<{ projectId: string }> };

export async function POST(request: Request, { params }: Params) {
  try {
    const session = await requireAgencySession();
    const { projectId } = await params;
    const project = await getProjectById(projectId);
    const body = analyzeRequirementsBodySchema.parse(await request.json());

    const result = await startRequirementAnalysis({
      clientId: project.client_id,
      projectId,
      transcriptId: body.transcriptId,
      actor: session,
    });

    return jsonOk(result, { status: 202 });
  } catch (error) {
    return jsonError(error);
  }
}
