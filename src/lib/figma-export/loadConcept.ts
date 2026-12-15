import "server-only";

import { AppError } from "@/lib/errors";
import { getSessionUser } from "@/lib/auth/session";
import {
  getSupabaseServerClient,
  getSupabaseServiceClient,
} from "@/lib/supabase/server";
import type { ConceptRecord } from "./types";

const COLUMNS =
  "id, client_id, project_id, title, prototype_html, design_spec, client_email";

type DesignRow = {
  id: string;
  client_id: string;
  project_id: string | null;
  title: string | null;
  prototype_html: string | null;
  design_spec: unknown;
  client_email: string | null;
};

function mapRow(row: DesignRow): ConceptRecord {
  return {
    id: row.id,
    clientId: row.client_id,
    projectId: row.project_id,
    title: row.title,
    clientEmail: row.client_email,
    prototypeHtml: row.prototype_html,
    designSpec: row.design_spec,
  };
}

/** User-scoped read. Row-level security hides designs the caller cannot access. */
export async function loadConceptAsUser(conceptId: string): Promise<ConceptRecord | null> {
  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    throw new AppError("NOT_CONFIGURED", "Supabase is not configured.");
  }
  const { data, error } = await supabase
    .from("design_concepts")
    .select(COLUMNS)
    .eq("id", conceptId)
    .maybeSingle();
  if (error) {
    throw new AppError("INTERNAL", "Failed to load the design.");
  }
  return data ? mapRow(data as DesignRow) : null;
}

export async function userCanAccessClient(clientId: string): Promise<boolean> {
  const supabase = await getSupabaseServerClient();
  if (!supabase) return false;
  const { data, error } = await supabase.rpc("user_can_access_client", {
    target_client_id: clientId,
  });
  if (error) return false;
  return data === true;
}

export async function currentUserId(): Promise<string | null> {
  const session = await getSessionUser();
  return session?.id ?? null;
}

/** Token-scoped read. Call only after the export token has been verified. */
export async function loadConceptForToken(conceptId: string): Promise<ConceptRecord | null> {
  const supabase = getSupabaseServiceClient();
  const { data, error } = await supabase
    .from("design_concepts")
    .select(COLUMNS)
    .eq("id", conceptId)
    .maybeSingle();
  if (error || !data) return null;
  return mapRow(data as DesignRow);
}
