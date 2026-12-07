import "server-only";

import { AppError } from "@/lib/errors";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { getClient, listEmailHistory } from "./clientService";
import { listProjects } from "./projectService";
import { getClientActivity } from "./activityService";

async function requireSupabase() {
  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    throw new AppError("NOT_CONFIGURED", "Supabase is not_configured.");
  }
  return supabase;
}

export async function getClientProfileBundle(clientId: string) {
  const supabase = await requireSupabase();
  const client = await getClient(clientId);

  const [
    projects,
    meetings,
    files,
    requirements,
    websites,
    versions,
    feedback,
    approvals,
    emailHistory,
    activity,
  ] = await Promise.all([
    listProjects(clientId),
    supabase
      .from("meetings")
      .select("id, title, scheduled_at, status, created_at")
      .eq("client_id", clientId)
      .order("created_at", { ascending: false })
      .limit(50),
    supabase
      .from("client_files")
      .select("id, file_name, mime_type, scan_status, created_at")
      .eq("client_id", clientId)
      .order("created_at", { ascending: false })
      .limit(50),
    supabase
      .from("requirement_versions")
      .select("id, project_id, version_number, status, created_at")
      .eq("client_id", clientId)
      .order("created_at", { ascending: false })
      .limit(50),
    supabase
      .from("websites")
      .select("id, project_id, name, status, staging_url, production_url, created_at")
      .eq("client_id", clientId)
      .order("created_at", { ascending: false })
      .limit(50),
    supabase
      .from("website_versions")
      .select("id, website_id, version_number, content_hash, origin, created_at")
      .eq("client_id", clientId)
      .order("created_at", { ascending: false })
      .limit(50),
    supabase
      .from("feedback")
      .select("id, body, rating, created_at")
      .eq("client_id", clientId)
      .order("created_at", { ascending: false })
      .limit(50),
    supabase
      .from("approvals")
      .select("id, website_version_id, scope, status, content_hash, created_at")
      .eq("client_id", clientId)
      .order("created_at", { ascending: false })
      .limit(50),
    listEmailHistory(clientId),
    getClientActivity(clientId),
  ]);

  const firstError =
    meetings.error ||
    files.error ||
    requirements.error ||
    websites.error ||
    versions.error ||
    feedback.error ||
    approvals.error;

  if (firstError) {
    throw new AppError("INTERNAL", "Failed to load client profile sections.", {
      cause: firstError,
    });
  }

  return {
    client,
    projects,
    meetings: meetings.data ?? [],
    files: files.data ?? [],
    requirements: requirements.data ?? [],
    websites: websites.data ?? [],
    versions: versions.data ?? [],
    feedback: feedback.data ?? [],
    approvals: approvals.data ?? [],
    emailHistory,
    activity,
  };
}
