import "server-only";

import { AppError } from "@/lib/errors";
import {
  getSupabaseServerClient,
  getSupabaseServiceClient,
} from "@/lib/supabase/server";

export type AiCacheKind =
  | "generation_context"
  | "requirement_context"
  | "revision_context"
  | "transcript_excerpt";

/**
 * Client-scoped AI context cache.
 * Never returns entries for a different client_id.
 */
export async function getClientScopedCache(input: {
  clientId: string;
  projectId?: string | null;
  cacheKind: AiCacheKind;
  contentHash: string;
  useServiceRole?: boolean;
}): Promise<{ payload: Record<string, unknown>; tokenEstimate: number | null } | null> {
  const supabase = input.useServiceRole
    ? getSupabaseServiceClient()
    : await getSupabaseServerClient();
  if (!supabase) {
    throw new AppError("NOT_CONFIGURED", "Supabase is not_configured.");
  }

  let query = supabase
    .from("ai_context_cache")
    .select("payload, token_estimate, expires_at, client_id, project_id")
    .eq("client_id", input.clientId)
    .eq("cache_kind", input.cacheKind)
    .eq("content_hash", input.contentHash)
    .gt("expires_at", new Date().toISOString());

  if (input.projectId) {
    query = query.eq("project_id", input.projectId);
  }

  const { data, error } = await query.maybeSingle();
  if (error || !data) return null;

  const row = data as {
    payload: Record<string, unknown>;
    token_estimate: number | null;
    client_id: string;
    project_id: string | null;
  };
  // Hard isolation: refuse any row that somehow mismatches client/project
  if (row.client_id !== input.clientId) return null;
  if (input.projectId && row.project_id && row.project_id !== input.projectId) {
    return null;
  }
  return { payload: row.payload, tokenEstimate: row.token_estimate };
}

export async function putClientScopedCache(input: {
  clientId: string;
  projectId?: string | null;
  cacheKind: AiCacheKind;
  contentHash: string;
  payload: Record<string, unknown>;
  tokenEstimate?: number | null;
  ttlHours?: number;
  useServiceRole?: boolean;
}): Promise<void> {
  const supabase = input.useServiceRole
    ? getSupabaseServiceClient()
    : await getSupabaseServerClient();
  if (!supabase) {
    throw new AppError("NOT_CONFIGURED", "Supabase is not_configured.");
  }

  const hours = input.ttlHours ?? 168;
  const expires = new Date(Date.now() + hours * 60 * 60 * 1000).toISOString();

  await supabase.from("ai_context_cache").upsert(
    {
      client_id: input.clientId,
      project_id: input.projectId ?? null,
      cache_kind: input.cacheKind,
      content_hash: input.contentHash,
      payload: input.payload,
      token_estimate: input.tokenEstimate ?? null,
      expires_at: expires,
    },
    { onConflict: "client_id,cache_kind,content_hash" },
  );
}
