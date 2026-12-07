import "server-only";

import { AppError } from "@/lib/errors";
import { getSupabaseServerClient } from "@/lib/supabase/server";

const PROVIDER_KEYS = [
  "manual_transcripts",
  "google_meet_transcripts",
  "zoom_transcripts",
  "teams_transcripts",
] as const;

/**
 * Integration availability. Automatic providers stay not_configured until
 * live account permissions are verified — never fabricate connected status.
 */
export async function getTranscriptIntegrationAvailability() {
  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    throw new AppError("NOT_CONFIGURED", "Supabase is not_configured.");
  }

  const { data, error } = await supabase
    .from("integration_settings")
    .select("integration_key, display_name, status, config, updated_at")
    .in("integration_key", [...PROVIDER_KEYS]);

  if (error) {
    throw new AppError("INTERNAL", "Failed to load integration settings.", {
      cause: error,
    });
  }

  const byKey = new Map(
    (data ?? []).map((row) => [
      (row as { integration_key: string }).integration_key,
      row,
    ]),
  );

  return PROVIDER_KEYS.map((key) => {
    const row = byKey.get(key) as
      | {
          integration_key: string;
          display_name: string;
          status: string;
          config: Record<string, unknown>;
          updated_at: string;
        }
      | undefined;

    const provider =
      key === "manual_transcripts"
        ? "manual"
        : key === "google_meet_transcripts"
          ? "google_meet"
          : key === "zoom_transcripts"
            ? "zoom"
            : "teams";

    return {
      key,
      provider,
      displayName: row?.display_name ?? key,
      status: row?.status ?? "not_configured",
      alwaysAvailable: provider === "manual",
      automaticRetrievalEnabled: false,
      requiresConsent: provider !== "manual",
      note:
        provider === "manual"
          ? "Manual upload is always available."
          : "Automatic retrieval disabled until account permissions, transcription settings, and participant consent are live-verified.",
      config: row?.config ?? {},
      updatedAt: row?.updated_at ?? null,
    };
  });
}
