import "server-only";

import { AppError } from "@/lib/errors";
import {
  CORRELATION_HEADER,
  SIGNATURE_HEADER,
  TIMESTAMP_HEADER,
  assertFreshTimestamp,
  signPayload,
  verifySignature,
} from "@/lib/n8n/signing";
import {
  N8N_WEBHOOK_PATHS,
  getN8nConfig,
  isN8nConfigured,
} from "@/lib/n8n/config";
import { claimReplayKey } from "@/lib/n8n/replay";
import { buildWorkflowEnvelope } from "@/lib/n8n/envelope";
import {
  applyWorkflowCallback,
  createWorkflowRun,
  findIdempotentRun,
  markWorkflowTriggerFailure,
} from "@/lib/n8n/workflowTracker";
import { notifyWorkflowFailure } from "@/lib/n8n/notifications";
import {
  type TriggerWorkflowInput,
  type WorkflowCallback,
  type WorkflowEnvelope,
  workflowCallbackSchema,
} from "@/types/n8n";

export { buildWorkflowEnvelope } from "@/lib/n8n/envelope";

async function postSignedEnvelope(
  webhookPath: string,
  envelope: WorkflowEnvelope,
  attempt: number,
): Promise<{ n8nExecutionId?: string }> {
  const config = getN8nConfig();
  const rawBody = JSON.stringify(envelope);
  const signature = signPayload(
    config.hmacSecret,
    envelope.timestamp,
    rawBody,
  );
  const url = `${config.baseUrl}/webhook/${webhookPath}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.triggerTimeoutMs);

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        [SIGNATURE_HEADER]: signature,
        [TIMESTAMP_HEADER]: envelope.timestamp,
        [CORRELATION_HEADER]: envelope.correlation_id,
        "x-aiwp-attempt": String(attempt),
      },
      body: rawBody,
      signal: controller.signal,
    });

    if (!response.ok) {
      const text = await response.text();
      throw new AppError("INTERNAL", `n8n webhook returned ${response.status}`, {
        details: { body: text.slice(0, 500) },
      });
    }

    const json = (await response.json().catch(() => ({}))) as {
      executionId?: string;
      n8n_execution_id?: string;
    };

    return {
      n8nExecutionId: json.executionId ?? json.n8n_execution_id,
    };
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new AppError("INTERNAL", "n8n trigger timed out.", {
        details: { timeoutMs: config.triggerTimeoutMs },
      });
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Accepts a workflow trigger asynchronously:
 * - persists job/run status in Supabase
 * - fires n8n webhook without blocking the browser on AI completion
 * - returns immediately with accepted/run ids
 */
export async function triggerWorkflowAsync(input: TriggerWorkflowInput) {
  if (!isN8nConfigured()) {
    throw new AppError("NOT_CONFIGURED", "n8n integration is not_configured.");
  }

  const existing = await findIdempotentRun(input.idempotencyKey);
  if (existing) {
    return {
      duplicate: true as const,
      workflowRunId: existing.workflow_run_id,
      snapshot: existing.response_snapshot,
    };
  }

  const config = getN8nConfig();
  const baseEnvelope = buildWorkflowEnvelope(input);
  const webhookPath = input.workflowPath ?? N8N_WEBHOOK_PATHS.dispatcher;

  const maxTriggerAttempts = Math.max(
    1,
    Math.min(
      10,
      input.maxTriggerAttempts ?? config.maxTriggerAttempts,
    ),
  );

  const run = await createWorkflowRun({
    envelope: baseEnvelope,
    workflowKey: webhookPath,
    maxAttempts: maxTriggerAttempts,
  });

  const envelope = {
    ...baseEnvelope,
    payload: {
      ...baseEnvelope.payload,
      workflow_run_id: run.id,
    },
  };

  let lastError: AppError | null = null;
  for (let attempt = 1; attempt <= maxTriggerAttempts; attempt += 1) {
    try {
      const result = await postSignedEnvelope(webhookPath, envelope, attempt);
      return {
        duplicate: false as const,
        accepted: true as const,
        workflowRunId: run.id,
        eventId: envelope.event_id,
        correlationId: envelope.correlation_id,
        n8nExecutionId: result.n8nExecutionId,
      };
    } catch (error) {
      lastError =
        error instanceof AppError
          ? error
          : new AppError("INTERNAL", "n8n trigger failed.", { cause: error });
    }
  }

  await markWorkflowTriggerFailure({
    workflowRunId: run.id,
    attempt: maxTriggerAttempts,
    error: {
      code: lastError?.code,
      message: lastError?.message ?? "Unknown trigger failure",
    },
  });

  await notifyWorkflowFailure({
    workflowRunId: run.id,
    clientId: envelope.client_id,
    correlationId: envelope.correlation_id,
    message: lastError?.message ?? "n8n trigger failed after retries",
  });

  throw lastError ?? new AppError("INTERNAL", "n8n trigger failed.");
}

export async function verifyAndParseCallback(input: {
  rawBody: string;
  signature: string | null;
  timestamp: string | null;
}): Promise<WorkflowCallback> {
  if (!isN8nConfigured()) {
    throw new AppError("NOT_CONFIGURED", "n8n integration is not_configured.");
  }

  const config = getN8nConfig();
  if (!input.signature || !input.timestamp) {
    throw new AppError("UNAUTHORIZED", "Missing signature or timestamp.");
  }

  try {
    assertFreshTimestamp(input.timestamp);
  } catch {
    throw new AppError(
      "UNAUTHORIZED",
      "Timestamp outside allowed skew window.",
    );
  }

  const ok = verifySignature({
    secret: config.hmacSecret,
    timestamp: input.timestamp,
    rawBody: input.rawBody,
    signature: input.signature,
  });
  if (!ok) {
    throw new AppError("UNAUTHORIZED", "Invalid webhook signature.");
  }

  let json: unknown;
  try {
    json = JSON.parse(input.rawBody);
  } catch {
    throw new AppError("BAD_REQUEST", "Callback body must be JSON.");
  }

  const callback = workflowCallbackSchema.parse(json);

  await claimReplayKey({
    scope: "n8n.callback",
    replayKey: `${callback.event_id}:${callback.status}`,
    correlationId: callback.correlation_id,
  });

  return callback;
}

export async function handleWorkflowCallback(callback: WorkflowCallback) {
  const result = await applyWorkflowCallback({
    workflowRunId: callback.workflow_run_id,
    idempotencyKey: callback.idempotency_key,
    status: callback.status,
    n8nExecutionId: callback.n8n_execution_id,
    error: callback.error,
    result: callback.result,
    correlationId: callback.correlation_id,
    eventType: callback.event_type,
    clientId: callback.client_id,
    projectId: callback.project_id,
  });

  if (
    callback.client_id &&
    callback.event_type === "client.registration" &&
    (callback.status === "succeeded" ||
      callback.status === "failed" ||
      callback.status === "running")
  ) {
    const { setClientProvisioningStatusFromWebhook } = await import(
      "@/services/clients/clientService"
    );
    const nextStatus =
      callback.status === "succeeded"
        ? "ready"
        : callback.status === "failed"
          ? "failed"
          : "provisioning";
    await setClientProvisioningStatusFromWebhook({
      clientId: callback.client_id,
      status: nextStatus,
      activateOnReady: true,
    });
  }

  if (
    callback.client_id &&
    (callback.event_type === "drive.provision" ||
      callback.event_type === "drive.reconcile")
  ) {
    const { applyDriveFolderCallback } = await import(
      "@/services/drive/driveFolderService"
    );
    const folders =
      (callback.result?.folders as Record<string, string> | undefined) ??
      undefined;
    await applyDriveFolderCallback({
      clientId: callback.client_id,
      status: callback.status,
      parentFolderId:
        (callback.result?.parent_folder_id as string | undefined) ?? null,
      folders,
      sharedDriveId:
        (callback.result?.shared_drive_id as string | undefined) ?? null,
      error: callback.error ?? null,
      partialFailure: Boolean(callback.result?.partial_failure),
    });
  }

  if (callback.client_id && callback.event_type === "drive.file.upload") {
    const { applyDriveUploadCallback } = await import(
      "@/services/drive/driveFileService"
    );
    await applyDriveUploadCallback({
      clientId: callback.client_id,
      clientFileId: callback.result?.client_file_id as string | undefined,
      status: callback.status,
      driveFileId:
        (callback.result?.drive_file_id as string | undefined) ?? null,
      webViewLink:
        (callback.result?.web_view_link as string | undefined) ?? null,
      error: callback.error ?? null,
      metadata: callback.result as Record<string, unknown> | undefined,
    });
  }

  if (callback.event_type?.startsWith("meeting.create.")) {
    const { applyMeetingProviderCallback } = await import(
      "@/services/transcripts/meetingService"
    );
    await applyMeetingProviderCallback({
      eventType: callback.event_type,
      clientId: callback.client_id,
      status: callback.status,
      result: callback.result,
      error: callback.error ?? null,
    });
  }

  if (
    callback.event_type === "design.concept.generate" ||
    callback.event_type === "design.concept.ready" ||
    callback.event_type === "design.concept.from_meet_notes" ||
    callback.event_type === "design.concept.from_client_drive_transcript"
  ) {
    const { applyDesignConceptWorkflowCallback } = await import(
      "@/services/design/designConceptService"
    );
    await applyDesignConceptWorkflowCallback({
      eventType: callback.event_type,
      clientId: callback.client_id,
      projectId: callback.project_id,
      status: callback.status,
      result: callback.result,
      error: callback.error,
      n8nExecutionId: callback.n8n_execution_id ?? null,
    });
  }

  if (callback.event_type?.startsWith("transcript.")) {
    const { applyTranscriptWorkflowCallback } = await import(
      "@/services/transcripts/transcriptService"
    );
    await applyTranscriptWorkflowCallback({
      eventType: callback.event_type,
      clientId: callback.client_id,
      status: callback.status,
      result: callback.result,
      error: callback.error ?? null,
    });
    if (callback.event_type.startsWith("transcript.provider.")) {
      const { applyMeetingProviderCallback } = await import(
        "@/services/transcripts/meetingService"
      );
      await applyMeetingProviderCallback({
        eventType: callback.event_type,
        clientId: callback.client_id,
        status: callback.status,
        result: callback.result,
        error: callback.error ?? null,
      });
    }
  }

  if (
    callback.client_id &&
    callback.event_type === "requirements.analyze"
  ) {
    const { applyRequirementAnalysisCallback } = await import(
      "@/services/requirements/requirementService"
    );
    await applyRequirementAnalysisCallback({
      clientId: callback.client_id,
      projectId: callback.project_id,
      status: callback.status,
      result: callback.result,
      error: callback.error ?? null,
    });
  }

  if (
    callback.client_id &&
    (callback.event_type === "website.generate" ||
      callback.event_type === "website.generate.validate")
  ) {
    const { applyGenerationWorkflowCallback } = await import(
      "@/services/generation/generationService"
    );
    await applyGenerationWorkflowCallback({
      clientId: callback.client_id,
      projectId: callback.project_id,
      status: callback.status,
      result: callback.result,
      error: callback.error ?? null,
    });
  }

  if (
    callback.client_id &&
    callback.event_type?.startsWith("wordpress.")
  ) {
    const { applyWordpressWorkflowCallback } = await import(
      "@/services/wordpress/wordpressSiteService"
    );
    await applyWordpressWorkflowCallback({
      clientId: callback.client_id,
      projectId: callback.project_id,
      status: callback.status,
      result: callback.result,
      error: callback.error ?? null,
    });
  }

  if (
    callback.client_id &&
    (callback.event_type === "website.snapshot" ||
      callback.event_type === "website.version_restore" ||
      callback.event_type === "website.version_integrity")
  ) {
    const { applyVersionWorkflowCallback } = await import(
      "@/services/versions/versionService"
    );
    await applyVersionWorkflowCallback({
      clientId: callback.client_id,
      projectId: callback.project_id,
      eventType: callback.event_type,
      status: callback.status,
      result: callback.result,
      error: callback.error ?? null,
    });
  }

  // Phase 13 sync workflows — primary state already committed in Next.js;
  // callbacks acknowledge orchestration only (no silent Elementor overwrite).
  if (
    callback.client_id &&
    (callback.event_type === "website.elementor_change" ||
      callback.event_type === "website.ai_revision" ||
      callback.event_type === "website.conflict_detection" ||
      callback.event_type === "website.sync_orchestrate")
  ) {
    // Intentionally no-op beyond workflow_runs update above.
  }

  // Phase 14 portal workflows — durable state in Supabase; callbacks acknowledge only.
  // Never surface workflow logs or credentials to the client portal.
  if (
    callback.client_id &&
    (callback.event_type === "portal.asset_submission" ||
      callback.event_type === "portal.feedback" ||
      callback.event_type === "portal.revision_request" ||
      callback.event_type === "portal.approval" ||
      callback.event_type === "portal.notification")
  ) {
    // Intentionally no-op beyond workflow_runs update above.
  }

  if (callback.client_id && callback.event_type === "website.qa") {
    const { applyQaWorkflowCallback } = await import(
      "@/services/qa/qaService"
    );
    await applyQaWorkflowCallback({
      clientId: callback.client_id,
      projectId: callback.project_id,
      status: callback.status,
      result: callback.result,
      error: callback.error ?? null,
    });
  }

  if (
    callback.client_id &&
    (callback.event_type === "website.publish" ||
      callback.event_type === "website.post_publish_verify")
  ) {
    const { applyPublishWorkflowCallback } = await import(
      "@/services/publish/publishService"
    );
    await applyPublishWorkflowCallback({
      clientId: callback.client_id,
      projectId: callback.project_id,
      eventType: callback.event_type,
      status: callback.status,
      result: callback.result,
      error: callback.error ?? null,
    });
  }

  if (
    callback.event_type === "backup.website" ||
    callback.event_type === "backup.database" ||
    callback.event_type === "backup.integrity" ||
    callback.event_type === "backup.recovery"
  ) {
    const { applyBackupWorkflowCallback } = await import(
      "@/services/backups/backupService"
    );
    await applyBackupWorkflowCallback({
      clientId: callback.client_id ?? null,
      projectId: callback.project_id,
      eventType: callback.event_type,
      status: callback.status,
      result: callback.result,
      error: callback.error ?? null,
    });
  }

  if (
    callback.event_type === "workflow.failure_notification" ||
    callback.event_type === "integration.health_monitor"
  ) {
    const { applyMonitoringWorkflowCallback } = await import(
      "@/services/monitoring/monitoringService"
    );
    await applyMonitoringWorkflowCallback({
      eventType: callback.event_type,
      status: callback.status,
      result: callback.result,
      error: callback.error ?? null,
      clientId: callback.client_id ?? null,
      projectId: callback.project_id,
      correlationId: callback.correlation_id,
      workflowRunId: callback.workflow_run_id,
    });
  }

  return result;
}
