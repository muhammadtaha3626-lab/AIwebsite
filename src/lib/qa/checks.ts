/** Catalogue of automated website QA checks (Playwright runner). */

export const QA_CHECK_IDS = [
  "availability",
  "page_loading",
  "broken_internal_links",
  "missing_images",
  "missing_assets",
  "navigation",
  "responsive_desktop",
  "responsive_tablet",
  "responsive_mobile",
  "console_errors",
  "basic_accessibility",
  "required_content",
  "basic_seo",
] as const;

export type QaCheckId = (typeof QA_CHECK_IDS)[number];

export type QaCheckResult = {
  id: QaCheckId | string;
  label: string;
  status: "passed" | "failed" | "warning" | "skipped";
  message: string;
  details?: unknown;
};

export type QaScreenshotRef = {
  viewport: "desktop" | "mobile" | "tablet";
  path?: string;
  storageKey?: string;
  contentType?: string;
  width: number;
  height: number;
};

export type QaRunnerReport = {
  schemaVersion: "1.0.0";
  targetUrl: string;
  startedAt: string;
  finishedAt: string;
  checks: QaCheckResult[];
  screenshots: QaScreenshotRef[];
  requiredCorrections: string[];
  summary: {
    passed: number;
    failed: number;
    warnings: number;
    skipped: number;
  };
};

export function summariseChecks(checks: QaCheckResult[]) {
  const summary = { passed: 0, failed: 0, warnings: 0, skipped: 0 };
  for (const c of checks) {
    if (c.status === "passed") summary.passed++;
    else if (c.status === "failed") summary.failed++;
    else if (c.status === "warning") summary.warnings++;
    else summary.skipped++;
  }
  return summary;
}

export function requiredCorrectionsFrom(checks: QaCheckResult[]): string[] {
  return checks
    .filter((c) => c.status === "failed")
    .map((c) => `${c.label}: ${c.message}`);
}

export const LIFECYCLE_STATUSES = [
  "draft",
  "generated",
  "qa_pending",
  "qa_failed",
  "agency_review",
  "client_review",
  "client_approved",
  "ready_to_publish",
  "publishing",
  "published",
  "publishing_failed",
] as const;

export type LifecycleStatus = (typeof LIFECYCLE_STATUSES)[number];
