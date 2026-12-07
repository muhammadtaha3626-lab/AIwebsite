import "server-only";

import { AppError } from "@/lib/errors";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import type { AiProvider } from "@/lib/ai/responseContract";

export type ProviderModelRow = {
  id: string;
  provider: AiProvider;
  model: string;
  display_name: string;
  enabled: boolean;
  live_verified: boolean;
  integration_status: "not_configured" | "configured" | "error";
  notes: string | null;
  sort_order: number;
};

async function requireSupabase() {
  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    throw new AppError("NOT_CONFIGURED", "Supabase is not_configured.");
  }
  return supabase;
}

/**
 * List configurable provider/model catalogue.
 * Never invents Cursor. Does not report not_configured as live success.
 */
export async function listProviderModels(input?: {
  enabledOnly?: boolean;
}): Promise<ProviderModelRow[]> {
  const supabase = await requireSupabase();
  let query = supabase
    .from("ai_provider_settings")
    .select(
      "id, provider, model, display_name, enabled, live_verified, integration_status, notes, sort_order",
    )
    .order("sort_order", { ascending: true });

  if (input?.enabledOnly) {
    query = query.eq("enabled", true);
  }

  const { data, error } = await query;
  if (error) {
    throw new AppError("INTERNAL", "Failed to list AI providers.", {
      cause: error,
    });
  }

  return (data ?? []) as ProviderModelRow[];
}

export async function assertProviderModelAllowed(input: {
  provider: AiProvider;
  model: string;
}): Promise<ProviderModelRow> {
  if (input.provider === ("cursor" as AiProvider)) {
    throw new AppError(
      "BAD_REQUEST",
      "Cursor must never be used as a runtime AI provider.",
    );
  }

  const supabase = await requireSupabase();
  const { data, error } = await supabase
    .from("ai_provider_settings")
    .select(
      "id, provider, model, display_name, enabled, live_verified, integration_status, notes, sort_order",
    )
    .eq("provider", input.provider)
    .eq("model", input.model)
    .maybeSingle();

  if (error) {
    throw new AppError("INTERNAL", "Failed to resolve provider model.", {
      cause: error,
    });
  }

  const row = data as ProviderModelRow | null;
  if (!row) {
    throw new AppError(
      "BAD_REQUEST",
      `Model "${input.model}" is not in the configurable catalogue for ${input.provider}. Add it to ai_provider_settings first.`,
    );
  }

  if (!row.enabled) {
    throw new AppError(
      "NOT_CONFIGURED",
      `Provider model ${input.provider}/${input.model} is disabled. Enable after configuring credentials in n8n.`,
    );
  }

  // Jobs may still be queued when enabled but not live-verified; status stays honest.
  return row;
}
