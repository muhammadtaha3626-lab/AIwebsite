import { APP_NAME, APP_PHASE } from "@/config/app";
import { isSupabaseConfigured } from "@/config/env";

export type HealthStatus = {
  status: "ok";
  service: string;
  phase: number;
  timestamp: string;
  integrations: {
    supabase: "configured" | "not_configured";
  };
};

export function getHealthStatus(now: Date = new Date()): HealthStatus {
  return {
    status: "ok",
    service: APP_NAME,
    phase: APP_PHASE,
    timestamp: now.toISOString(),
    integrations: {
      supabase: isSupabaseConfigured() ? "configured" : "not_configured",
    },
  };
}

