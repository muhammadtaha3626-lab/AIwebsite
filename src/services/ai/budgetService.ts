import "server-only";

import { AppError } from "@/lib/errors";
import { DEFAULT_VALIDATION_MAX_ATTEMPTS } from "@/lib/website-schema/validate";
import {
  getSupabaseServerClient,
  getSupabaseServiceClient,
} from "@/lib/supabase/server";

export type GenerationLimits = {
  max_jobs_per_day: number;
  max_tokens_per_job: number;
  max_tokens_per_day: number;
  max_estimated_cost_usd_per_day: number;
  max_validation_attempts: number;
  max_trigger_attempts: number;
};

const DEFAULT_LIMITS: GenerationLimits = {
  max_jobs_per_day: 50,
  max_tokens_per_job: 120_000,
  max_tokens_per_day: 500_000,
  max_estimated_cost_usd_per_day: 50,
  max_validation_attempts: DEFAULT_VALIDATION_MAX_ATTEMPTS,
  max_trigger_attempts: 3,
};

export async function resolveAiLimits(input: {
  projectId: string;
  clientId?: string | null;
  useServiceRole?: boolean;
}): Promise<GenerationLimits> {
  const supabase = input.useServiceRole
    ? getSupabaseServiceClient()
    : await getSupabaseServerClient();
  if (!supabase) {
    throw new AppError("NOT_CONFIGURED", "Supabase is not_configured.");
  }

  const { data: projectLimit } = await supabase
    .from("ai_generation_limits")
    .select("*")
    .eq("project_id", input.projectId)
    .maybeSingle();

  if (projectLimit) {
    return mergeLimits(projectLimit as Record<string, unknown>);
  }

  const { data: globalLimit } = await supabase
    .from("ai_generation_limits")
    .select("*")
    .is("project_id", null)
    .is("client_id", null)
    .maybeSingle();

  return globalLimit
    ? mergeLimits(globalLimit as Record<string, unknown>)
    : DEFAULT_LIMITS;
}

function mergeLimits(row: Record<string, unknown>): GenerationLimits {
  return {
    max_jobs_per_day: num(row.max_jobs_per_day, DEFAULT_LIMITS.max_jobs_per_day),
    max_tokens_per_job: num(
      row.max_tokens_per_job,
      DEFAULT_LIMITS.max_tokens_per_job,
    ),
    max_tokens_per_day: num(
      row.max_tokens_per_day,
      DEFAULT_LIMITS.max_tokens_per_day,
    ),
    max_estimated_cost_usd_per_day: num(
      row.max_estimated_cost_usd_per_day,
      DEFAULT_LIMITS.max_estimated_cost_usd_per_day,
    ),
    max_validation_attempts: num(
      row.max_validation_attempts,
      DEFAULT_LIMITS.max_validation_attempts,
    ),
    max_trigger_attempts: num(
      row.max_trigger_attempts,
      DEFAULT_LIMITS.max_trigger_attempts,
    ),
  };
}

function num(value: unknown, fallback: number): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const n = Number(value);
    if (Number.isFinite(n)) return n;
  }
  return fallback;
}

function startOfUtcDay(): string {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  return d.toISOString();
}

/**
 * Enforce configurable request limits and budget controls before AI trigger.
 */
export async function assertAiBudgetAllows(input: {
  projectId: string;
  clientId: string;
  estimatedPromptTokens: number;
  limits: GenerationLimits;
  useServiceRole?: boolean;
}): Promise<{
  jobsToday: number;
  tokensToday: number;
  costToday: number;
}> {
  const supabase = input.useServiceRole
    ? getSupabaseServiceClient()
    : await getSupabaseServerClient();
  if (!supabase) {
    throw new AppError("NOT_CONFIGURED", "Supabase is not_configured.");
  }

  const since = startOfUtcDay();
  const { count: jobsToday } = await supabase
    .from("ai_generation_jobs")
    .select("id", { count: "exact", head: true })
    .eq("project_id", input.projectId)
    .eq("client_id", input.clientId)
    .gte("created_at", since);

  if ((jobsToday ?? 0) >= input.limits.max_jobs_per_day) {
    throw new AppError(
      "CONFLICT",
      `Generation job limit reached (${input.limits.max_jobs_per_day}/day).`,
    );
  }

  if (input.estimatedPromptTokens > input.limits.max_tokens_per_job) {
    throw new AppError(
      "BAD_REQUEST",
      `Estimated context tokens (${input.estimatedPromptTokens}) exceed max_tokens_per_job (${input.limits.max_tokens_per_job}). Narrow mode/page/component scope.`,
    );
  }

  const { data: jobs } = await supabase
    .from("ai_generation_jobs")
    .select("token_usage, cost_estimate")
    .eq("project_id", input.projectId)
    .eq("client_id", input.clientId)
    .gte("created_at", since);

  let tokensToday = 0;
  let costToday = 0;
  for (const row of jobs ?? []) {
    const usage = (row as { token_usage?: { totalTokens?: number } | null })
      .token_usage;
    if (usage && typeof usage.totalTokens === "number") {
      tokensToday += usage.totalTokens;
    }
    const cost = (row as { cost_estimate?: { amount?: number | null } | null })
      .cost_estimate;
    if (cost && typeof cost.amount === "number") {
      costToday += cost.amount;
    }
  }

  if (tokensToday + input.estimatedPromptTokens > input.limits.max_tokens_per_day) {
    throw new AppError(
      "CONFLICT",
      `Daily token budget would be exceeded (${input.limits.max_tokens_per_day}/day).`,
    );
  }

  if (costToday >= input.limits.max_estimated_cost_usd_per_day) {
    throw new AppError(
      "CONFLICT",
      `Daily estimated cost budget reached ($${input.limits.max_estimated_cost_usd_per_day}/day).`,
    );
  }

  return {
    jobsToday: jobsToday ?? 0,
    tokensToday,
    costToday,
  };
}
