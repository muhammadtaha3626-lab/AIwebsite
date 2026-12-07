import "server-only";

import { AppError } from "@/lib/errors";
import { getSupabaseServiceClient } from "@/lib/supabase/server";

/**
 * Replay protection: insert-once key. Concurrent duplicates raise CONFLICT.
 * Service-role only (webhooks are unauthenticated from browser POV).
 */
export async function claimReplayKey(input: {
  scope: string;
  replayKey: string;
  correlationId?: string;
  ttlMs?: number;
}): Promise<void> {
  const expiresAt = new Date(
    Date.now() + (input.ttlMs ?? 24 * 60 * 60 * 1000),
  ).toISOString();

  const supabase = getSupabaseServiceClient();
  const { error } = await supabase.from("webhook_replay_keys").insert({
    scope: input.scope,
    replay_key: input.replayKey,
    correlation_id: input.correlationId ?? null,
    expires_at: expiresAt,
  });

  if (error) {
    if (error.code === "23505") {
      throw new AppError("CONFLICT", "Replay detected for webhook event.", {
        details: { scope: input.scope, replayKey: input.replayKey },
      });
    }
    throw new AppError("INTERNAL", "Failed to claim replay key.", {
      cause: error,
    });
  }
}
