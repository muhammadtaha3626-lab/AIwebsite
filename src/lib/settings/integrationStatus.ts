export type IntegrationStatus = "configured" | "not_configured" | "error";

export type IntegrationRow = {
  key: string;
  label: string;
  status: IntegrationStatus;
  detail: string;
};

export type ProbeResult =
  | { state: "missing"; detail?: string }
  | { state: "ok"; detail: string }
  | { state: "error"; detail: string };

export type SettingsProbes = {
  supabase: ProbeResult;
  n8n: ProbeResult;
  googleDrive: ProbeResult;
  wordpress: ProbeResult;
  aiProviders: ProbeResult;
};

const MISSING_DETAIL: Record<keyof SettingsProbes, string> = {
  supabase: "URL and anon key are not set",
  n8n: "Base URL or webhook secret is not set",
  googleDrive: "No live-verified Drive check yet",
  wordpress: "No live-verified WordPress check yet",
  aiProviders: "No live-verified provider yet",
};

const LABELS: Record<keyof SettingsProbes, string> = {
  supabase: "Supabase",
  n8n: "n8n",
  googleDrive: "Google Drive",
  wordpress: "WordPress",
  aiProviders: "AI providers (via n8n)",
};

export function buildSettingsIntegrations(
  probes: SettingsProbes,
): IntegrationRow[] {
  return (Object.keys(LABELS) as Array<keyof SettingsProbes>).map((key) => {
    const probe = probes[key];
    if (probe.state === "ok") {
      return {
        key,
        label: LABELS[key],
        status: "configured",
        detail: probe.detail,
      };
    }
    if (probe.state === "error") {
      return {
        key,
        label: LABELS[key],
        status: "error",
        detail: probe.detail,
      };
    }
    return {
      key,
      label: LABELS[key],
      status: "not_configured",
      detail: probe.detail ?? MISSING_DETAIL[key],
    };
  });
}

export function interpretSupabaseHealth(
  status: number,
  isJson: boolean,
): ProbeResult {
  if (status === 200 && isJson) {
    return { state: "ok", detail: "Auth health check succeeded" };
  }
  return {
    state: "error",
    detail: `Auth health check returned HTTP ${status}`,
  };
}

export function interpretN8nHealth(status: number, body: unknown): ProbeResult {
  const service =
    body &&
    typeof body === "object" &&
    "service" in body &&
    typeof body.service === "string"
      ? body.service
      : null;
  const ok =
    body &&
    typeof body === "object" &&
    "status" in body &&
    body.status === "ok";
  if (status === 200 && ok && service === "aiwp-n8n-health") {
    return { state: "ok", detail: "Health webhook returned ok" };
  }
  return {
    state: "error",
    detail: `Health webhook returned HTTP ${status}`,
  };
}

export function interpretStoredHealth(input: {
  status: string;
  liveVerified: boolean;
} | null): ProbeResult {
  if (!input?.liveVerified) {
    return { state: "missing" };
  }
  if (input.status === "healthy") {
    return { state: "ok", detail: "Live-verified health check" };
  }
  if (input.status === "degraded" || input.status === "unhealthy") {
    return { state: "error", detail: `Live check is ${input.status}` };
  }
  return { state: "missing" };
}

export function preferProbe(
  primary: ProbeResult,
  secondary: ProbeResult,
): ProbeResult {
  if (primary.state === "ok") return primary;
  if (secondary.state === "ok") return secondary;
  if (primary.state === "error") return primary;
  if (secondary.state === "error") return secondary;
  return { state: "missing" };
}

/** Keep a live-verified result. An active n8n webhook is not a successful live call. */
export function noteActiveOnN8n(
  live: ProbeResult,
  active: boolean,
  activeDetail: string,
): ProbeResult {
  if (live.state !== "missing") return live;
  if (!active) return { state: "missing" };
  return { state: "missing", detail: activeDetail };
}

export function interpretAiProviders(
  rows: Array<{ live_verified: boolean; integration_status: string }>,
): ProbeResult {
  const verified = rows.filter(
    (row) => row.live_verified && row.integration_status === "configured",
  );
  if (verified.length > 0) {
    return {
      state: "ok",
      detail: `${verified.length} live-verified model${verified.length === 1 ? "" : "s"}`,
    };
  }
  const failed = rows.filter(
    (row) => row.live_verified && row.integration_status === "error",
  );
  if (failed.length > 0) {
    return { state: "error", detail: "A live-verified provider check failed" };
  }
  return { state: "missing" };
}
