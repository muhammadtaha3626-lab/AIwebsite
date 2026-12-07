import "server-only";

import { AppError } from "@/lib/errors";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { getClient } from "./clientService";
import type { SessionUser } from "@/lib/auth/session";
import type { Database } from "@/types/database";

type Project = Database["public"]["Tables"]["projects"]["Row"];

async function requireSupabase() {
  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    throw new AppError("NOT_CONFIGURED", "Supabase is not_configured.");
  }
  return supabase;
}

export async function listProjects(clientId: string): Promise<Project[]> {
  const supabase = await requireSupabase();
  await getClient(clientId);

  const { data, error } = await supabase
    .from("projects")
    .select("*")
    .eq("client_id", clientId)
    .order("created_at", { ascending: false });

  if (error) {
    throw new AppError("INTERNAL", "Failed to list projects.", { cause: error });
  }

  return (data ?? []) as Project[];
}

export async function getProjectById(projectId: string): Promise<Project> {
  const supabase = await requireSupabase();
  const { data, error } = await supabase
    .from("projects")
    .select("*")
    .eq("id", projectId)
    .maybeSingle();

  if (error || !data) {
    throw new AppError("NOT_FOUND", "Project not found.", { cause: error });
  }

  return data as Project;
}

export async function createProject(input: {
  clientId: string;
  name: string;
  actor: SessionUser;
}): Promise<Project> {
  const supabase = await requireSupabase();
  await getClient(input.clientId);

  const { data, error } = await supabase
    .from("projects")
    .insert({
      client_id: input.clientId,
      name: input.name,
      status: "active",
    })
    .select("*")
    .single();

  if (error || !data) {
    throw new AppError("INTERNAL", "Failed to create project.", { cause: error });
  }

  await supabase.from("audit_logs").insert({
    actor_user_id: input.actor.id,
    client_id: input.clientId,
    action: "project.created",
    resource_type: "projects",
    resource_id: (data as Project).id,
    metadata: { name: input.name },
  });

  return data as Project;
}

export async function updateProject(input: {
  clientId: string;
  projectId: string;
  name?: string;
  status?: "active" | "paused" | "archived";
  actor: SessionUser;
}): Promise<Project> {
  const supabase = await requireSupabase();
  await getClient(input.clientId);

  const patch: Record<string, unknown> = {};
  if (input.name !== undefined) patch.name = input.name;
  if (input.status !== undefined) patch.status = input.status;

  const { data, error } = await supabase
    .from("projects")
    .update(patch)
    .eq("id", input.projectId)
    .eq("client_id", input.clientId)
    .select("*")
    .single();

  if (error || !data) {
    throw new AppError("NOT_FOUND", "Project not found for client.", {
      cause: error,
    });
  }

  await supabase.from("audit_logs").insert({
    actor_user_id: input.actor.id,
    client_id: input.clientId,
    action: "project.updated",
    resource_type: "projects",
    resource_id: input.projectId,
    metadata: patch,
  });

  return data as Project;
}
