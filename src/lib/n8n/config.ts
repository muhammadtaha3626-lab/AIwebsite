import "server-only";

import { z } from "zod";
import { getServerEnv } from "@/config/env";
import { AppError } from "@/lib/errors";

const emptyToUndefined = (value: unknown) =>
  value === "" || value === undefined || value === null ? undefined : value;

const n8nEnvSchema = z.object({
  N8N_BASE_URL: z.preprocess(emptyToUndefined, z.string().url().optional()),
  N8N_WEBHOOK_HMAC_SECRET: z.preprocess(
    emptyToUndefined,
    z.string().min(16).optional(),
  ),
  N8N_TRIGGER_TIMEOUT_MS: z.coerce.number().int().positive().default(15_000),
  N8N_MAX_TRIGGER_ATTEMPTS: z.coerce.number().int().positive().default(3),
});

export type N8nRuntimeConfig = {
  baseUrl: string;
  hmacSecret: string;
  triggerTimeoutMs: number;
  maxTriggerAttempts: number;
};

export function isN8nConfigured(): boolean {
  const env = getServerEnv();
  const parsed = n8nEnvSchema.safeParse({
    N8N_BASE_URL: process.env.N8N_BASE_URL,
    N8N_WEBHOOK_HMAC_SECRET: env.N8N_WEBHOOK_HMAC_SECRET,
    N8N_TRIGGER_TIMEOUT_MS: process.env.N8N_TRIGGER_TIMEOUT_MS,
    N8N_MAX_TRIGGER_ATTEMPTS: process.env.N8N_MAX_TRIGGER_ATTEMPTS,
  });
  if (!parsed.success) {
    return false;
  }
  return Boolean(parsed.data.N8N_BASE_URL && parsed.data.N8N_WEBHOOK_HMAC_SECRET);
}

export function getN8nConfig(): N8nRuntimeConfig {
  const env = getServerEnv();
  const parsed = n8nEnvSchema.safeParse({
    N8N_BASE_URL: process.env.N8N_BASE_URL,
    N8N_WEBHOOK_HMAC_SECRET: env.N8N_WEBHOOK_HMAC_SECRET,
    N8N_TRIGGER_TIMEOUT_MS: process.env.N8N_TRIGGER_TIMEOUT_MS,
    N8N_MAX_TRIGGER_ATTEMPTS: process.env.N8N_MAX_TRIGGER_ATTEMPTS,
  });

  if (
    !parsed.success ||
    !parsed.data.N8N_BASE_URL ||
    !parsed.data.N8N_WEBHOOK_HMAC_SECRET
  ) {
    throw new AppError("NOT_CONFIGURED", "n8n integration is not_configured.");
  }

  return {
    baseUrl: parsed.data.N8N_BASE_URL.replace(/\/$/, ""),
    hmacSecret: parsed.data.N8N_WEBHOOK_HMAC_SECRET,
    triggerTimeoutMs: parsed.data.N8N_TRIGGER_TIMEOUT_MS,
    maxTriggerAttempts: parsed.data.N8N_MAX_TRIGGER_ATTEMPTS,
  };
}

/** Default webhook paths for foundation workflows (inactive until activated in n8n). */
export const N8N_WEBHOOK_PATHS = {
  dispatcher: "aiwp/dispatcher",
  healthCheck: "aiwp/health-check",
  clientRegistration: "aiwp/client-registration",
  driveProvision: "aiwp/google-drive-provisioning",
  driveUpload: "aiwp/google-drive-file-upload",
  driveManage: "aiwp/google-drive-file-management",
  driveReconcile: "aiwp/google-drive-reconciliation",
  transcriptManualIntake: "aiwp/manual-transcript-intake",
  transcriptGoogleMeet: "aiwp/google-meet-transcript",
  transcriptZoom: "aiwp/zoom-transcript",
  transcriptTeams: "aiwp/teams-transcript",
  transcriptNormalise: "aiwp/transcript-normalisation",
  zoomMeetingCreate: "aiwp/zoom-meeting-create",
  googleMeetMeetingCreate: "aiwp/google-meet-meeting-create",
  designConceptGeneration: "aiwp/design-concept-generation",
  meetNotesDesignConcept: "aiwp/meet-notes-design-concept",
  transcriptToWebsiteDesign: "aiwp/transcript-to-website-design",
  requirementsAnalyze: "aiwp/ai-requirement-analysis",
  requirementsChangeDetection: "aiwp/requirement-change-detection",
  requirementsApproval: "aiwp/requirement-approval",
  aiProviderRouter: "aiwp/ai-provider-router",
  openaiGeneration: "aiwp/openai-generation",
  geminiGeneration: "aiwp/gemini-generation",
  claudeGeneration: "aiwp/claude-generation",
  websiteJsonValidation: "aiwp/website-json-validation",
  websiteGenerationOrchestrator: "aiwp/website-generation-orchestrator",
  wordpressWebsiteGeneration: "aiwp/wordpress-website-generation",
  wordpressPageUpdate: "aiwp/wordpress-page-update",
  wordpressAssetSync: "aiwp/wordpress-asset-sync",
  wordpressPreviewGeneration: "aiwp/wordpress-preview-generation",
  websiteSnapshot: "aiwp/website-snapshot",
  versionRestoration: "aiwp/version-restoration",
  versionIntegrityCheck: "aiwp/version-integrity-check",
  elementorChangeCapture: "aiwp/elementor-change-capture",
  aiWebsiteRevision: "aiwp/ai-website-revision",
  websiteConflictDetection: "aiwp/website-conflict-detection",
  websiteSyncOrchestrator: "aiwp/website-sync-orchestrator",
  clientAssetSubmission: "aiwp/client-asset-submission",
  clientFeedback: "aiwp/client-feedback",
  clientRevisionRequest: "aiwp/client-revision-request",
  clientApproval: "aiwp/client-approval",
  clientNotification: "aiwp/client-notification",
  websiteQa: "aiwp/website-qa",
  websiteReview: "aiwp/website-review",
  publishingAuthorisation: "aiwp/publishing-authorisation",
  websitePublishing: "aiwp/website-publishing",
  postPublishingVerification: "aiwp/post-publishing-verification",
  scheduledWebsiteBackup: "aiwp/scheduled-website-backup",
  databaseBackup: "aiwp/database-backup",
  backupIntegrityVerification: "aiwp/backup-integrity-verification",
  backupRecovery: "aiwp/backup-recovery",
  workflowFailureNotification: "aiwp/workflow-failure-notification",
  integrationHealthMonitor: "aiwp/integration-health-monitor",
} as const;
