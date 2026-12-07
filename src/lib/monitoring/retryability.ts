/**
 * Manual retry is only valid for failed runs that were triggered via an
 * n8n production webhook. Error-handler / orphan callback rows use keys
 * like `00-error-handler` (Error Trigger — no webhook) and must not be
 * POSTed to `/webhook/{key}` (that yields HTTP 404).
 */
export function isWebhookTriggeredWorkflowKey(
  workflowKey: string,
  knownWebhookPaths: ReadonlySet<string>,
): boolean {
  if (!workflowKey || knownWebhookPaths.size === 0) return false;
  return knownWebhookPaths.has(workflowKey);
}

export function canRetryWorkflowRun(input: {
  status: string;
  attemptCount: number;
  maxAttempts: number;
  workflowKey: string;
  knownWebhookPaths: ReadonlySet<string>;
}): { ok: true } | { ok: false; reason: string } {
  if (input.status !== "failed") {
    return { ok: false, reason: "Only failed runs can be retried." };
  }
  if (input.attemptCount >= input.maxAttempts) {
    return {
      ok: false,
      reason: `Retry bound reached (${input.attemptCount}/${input.maxAttempts}). Use manual recovery procedures.`,
    };
  }
  if (
    !isWebhookTriggeredWorkflowKey(
      input.workflowKey,
      input.knownWebhookPaths,
    )
  ) {
    return {
      ok: false,
      reason:
        "This run is not webhook-triggered (e.g. n8n error handler) and cannot be retried from the app. Recover in n8n or re-run the original workflow.",
    };
  }
  return { ok: true };
}
