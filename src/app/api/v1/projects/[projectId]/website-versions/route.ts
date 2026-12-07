import { jsonError, jsonOk } from "@/lib/api/response";
import { requireAgencySession } from "@/lib/api/agencyGuard";
import { getProjectById } from "@/services/clients/projectService";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { AppError } from "@/lib/errors";

type Params = { params: Promise<{ projectId: string }> };

export async function GET(_request: Request, { params }: Params) {
  try {
    await requireAgencySession();
    const { projectId } = await params;
    await getProjectById(projectId);

    const supabase = await getSupabaseServerClient();
    if (!supabase) {
      throw new AppError("NOT_CONFIGURED", "Supabase is not_configured.");
    }

    const { data, error } = await supabase
      .from("website_versions")
      .select(
        "id, website_id, version_number, origin, provider, model, content_hash, requirement_version_id, created_at, parent_version_id",
      )
      .eq("project_id", projectId)
      .order("version_number", { ascending: false });

    if (error) {
      throw new AppError("INTERNAL", "Failed to list website versions.", {
        cause: error,
      });
    }

    return jsonOk({ items: data ?? [] });
  } catch (error) {
    return jsonError(error);
  }
}
