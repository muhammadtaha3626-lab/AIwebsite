import "server-only";

import { isSupabaseConfigured, getPublicEnv } from "@/config/env";
import {
  getN8nConfig,
  isN8nConfigured,
  N8N_WEBHOOK_PATHS,
} from "@/lib/n8n/config";
import {
  buildSettingsIntegrations,
  interpretAiProviders,
  interpretN8nHealth,
  interpretStoredHealth,
  interpretSupabaseHealth,
  noteActiveOnN8n,
  preferProbe,
  type IntegrationRow,
  type ProbeResult,
} from "@/lib/settings/integrationStatus";
import { getSupabaseServerClient } from "@/lib/supabase/server";

const PROBE_TIMEOUT_MS = 8_000;

async function probeSupabase(): Promise<ProbeResult> {
  if (!isSupabaseConfigured()) {
    return { state: "missing" };
  }
  const env = getPublicEnv();
  const url = new URL("/auth/v1/health", env.NEXT_PUBLIC_SUPABASE_URL);
  try {
    const response = await fetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
      headers: {
        apikey: env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        Authorization: `Bearer ${env.NEXT_PUBLIC_SUPABASE_ANON_KEY}`,
      },
    });
    const contentType = response.headers.get("content-type") ?? "";
    return interpretSupabaseHealth(
      response.status,
      contentType.includes("application/json"),
    );
  } catch {
    return { state: "error", detail: "Auth health check did not respond" };
  }
}

async function probeN8n(): Promise<ProbeResult> {
  if (!isN8nConfigured()) {
    return { state: "missing" };
  }
  const { baseUrl } = getN8nConfig();
  try {
    const response = await fetch(
      `${baseUrl}/webhook/aiwp/health-check`,
      {
        method: "POST",
        cache: "no-store",
        signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          event_id: crypto.randomUUID(),
          correlation_id: crypto.randomUUID(),
          schema_version: "1.0.0",
        }),
      },
    );
    const body: unknown = await response.json().catch(() => null);
    return interpretN8nHealth(response.status, body);
  } catch {
    return { state: "error", detail: "Health webhook did not respond" };
  }
}

function latestLiveFlag(
  rows: Array<{
    integration_key: string;
    status: string;
    details: unknown;
    checked_at: string;
  }>,
  key: string,
): ProbeResult {
  const match = rows.find((row) => row.integration_key === key);
  const details =
    match?.details && typeof match.details === "object"
      ? (match.details as { live_verified?: unknown })
      : null;
  return interpretStoredHealth(
    match
      ? {
          status: match.status,
          liveVerified: details?.live_verified === true,
        }
      : null,
  );
}

async function loadStoredProbes(): Promise<{
  googleDrive: ProbeResult;
  wordpress: ProbeResult;
  aiProviders: ProbeResult;
}> {
  const missing = {
    googleDrive: { state: "missing" } as ProbeResult,
    wordpress: { state: "missing" } as ProbeResult,
    aiProviders: { state: "missing" } as ProbeResult,
  };
  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    return missing;
  }

  const [healthResult, providerResult] = await Promise.all([
    supabase
      .from("integration_health_checks")
      .select("integration_key, status, details, checked_at")
      .order("checked_at", { ascending: false })
      .limit(100),
    supabase
      .from("ai_provider_settings")
      .select("live_verified, integration_status"),
  ]);

  const healthRows = healthResult.error ? [] : (healthResult.data ?? []);
  const providerRows = providerResult.error
    ? []
    : (providerResult.data ?? []).map((row) => ({
        live_verified: row.live_verified === true,
        integration_status: String(row.integration_status),
      }));

  const fromHealth = interpretAiProviders(
    ["openai", "gemini", "anthropic"].flatMap((key) => {
      const probe = latestLiveFlag(healthRows, key);
      if (probe.state === "ok") {
        return [{ live_verified: true, integration_status: "configured" }];
      }
      if (probe.state === "error") {
        return [{ live_verified: true, integration_status: "error" }];
      }
      return [];
    }),
  );
  const aiProviders = preferProbe(
    interpretAiProviders(providerRows),
    fromHealth,
  );

  return {
    googleDrive: latestLiveFlag(healthRows, "google_drive"),
    wordpress: latestLiveFlag(healthRows, "wordpress"),
    aiProviders,
  };
}

async function workflowIsActive(baseUrl: string, path: string): Promise<boolean> {
  try {
    const response = await fetch(`${baseUrl}/webhook/${path}`, {
      method: "GET",
      cache: "no-store",
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
    });
    const body = await response.text();
    return body.includes("not registered for GET");
  } catch {
    return false;
  }
}

async function activeN8nWorkflows(): Promise<{
  drive: boolean;
  providers: string[];
}> {
  if (!isN8nConfigured()) {
    return { drive: false, providers: [] };
  }
  const { baseUrl } = getN8nConfig();
  const checks: Array<[string, string]> = [
    ["drive", N8N_WEBHOOK_PATHS.driveProvision],
    ["OpenAI", N8N_WEBHOOK_PATHS.openaiGeneration],
    ["Gemini", N8N_WEBHOOK_PATHS.geminiGeneration],
    ["Claude", N8N_WEBHOOK_PATHS.claudeGeneration],
  ];
  const results = await Promise.all(
    checks.map(async ([name, path]) => ({
      name,
      active: await workflowIsActive(baseUrl, path),
    })),
  );
  return {
    drive: results.some((item) => item.name === "drive" && item.active),
    providers: results
      .filter((item) => item.name !== "drive" && item.active)
      .map((item) => item.name),
  };
}

export async function loadSettingsIntegrations(): Promise<IntegrationRow[]> {
  const [supabase, n8n, stored, active] = await Promise.all([
    probeSupabase(),
    probeN8n(),
    loadStoredProbes(),
    activeN8nWorkflows(),
  ]);
  const providerDetail =
    active.providers.length > 0
      ? `${active.providers.join(", ")} workflows are active on n8n. No live model call has been verified.`
      : "";
  return buildSettingsIntegrations({
    supabase,
    n8n,
    googleDrive: noteActiveOnN8n(
      stored.googleDrive,
      active.drive,
      "Google Drive workflows are active on n8n. No live Drive call has been verified.",
    ),
    wordpress: stored.wordpress,
    aiProviders: noteActiveOnN8n(
      stored.aiProviders,
      providerDetail.length > 0,
      providerDetail,
    ),
  });
}
