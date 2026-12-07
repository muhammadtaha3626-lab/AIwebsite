export type PublishGateFailure = {
  code: string;
  message: string;
};

/**
 * Pure publish gate checks — used by service + unit tests.
 * Unapproved or modified (hash mismatch) versions cannot publish.
 */
export function evaluatePublishGates(input: {
  actorIsAgency: boolean;
  websiteClientId: string;
  versionClientId: string;
  websiteId: string;
  versionWebsiteId: string;
  versionId: string;
  lifecycleStatus: string;
  storedContentHash: string;
  requestedContentHash: string;
  clientApproval: {
    id: string;
    status: string;
    content_hash: string;
    website_version_id: string;
  } | null;
  agencyApproval: {
    id: string;
    status: string;
    content_hash: string;
    website_version_id: string;
  } | null;
  qaReport: { id: string; status: string; content_hash: string } | null;
  environment: "staging" | "production";
}): { ok: true } | { ok: false; failures: PublishGateFailure[] } {
  const failures: PublishGateFailure[] = [];

  if (!input.actorIsAgency) {
    failures.push({
      code: "FORBIDDEN",
      message: "Only authorised agency users may publish.",
    });
  }
  if (input.websiteClientId !== input.versionClientId) {
    failures.push({
      code: "FORBIDDEN",
      message: "Version does not belong to the website client.",
    });
  }
  if (input.websiteId !== input.versionWebsiteId) {
    failures.push({
      code: "FORBIDDEN",
      message: "Version does not belong to the target website.",
    });
  }
  if (input.storedContentHash !== input.requestedContentHash) {
    failures.push({
      code: "CONFLICT",
      message:
        "Content hash does not match the stored version — modified versions cannot be published.",
    });
  }
  if (input.lifecycleStatus !== "ready_to_publish") {
    failures.push({
      code: "BAD_REQUEST",
      message: `Lifecycle must be ready_to_publish (current: ${input.lifecycleStatus}).`,
    });
  }
  if (!input.qaReport || input.qaReport.status !== "passed") {
    failures.push({
      code: "BAD_REQUEST",
      message: "Required QA status is passed.",
    });
  } else if (input.qaReport.content_hash !== input.storedContentHash) {
    failures.push({
      code: "CONFLICT",
      message: "QA report content hash does not match version.",
    });
  }
  if (
    !input.clientApproval ||
    input.clientApproval.status !== "approved" ||
    input.clientApproval.website_version_id !== input.versionId ||
    input.clientApproval.content_hash !== input.storedContentHash
  ) {
    failures.push({
      code: "BAD_REQUEST",
      message: "Valid client approval for exact version + content hash required.",
    });
  }
  if (
    !input.agencyApproval ||
    input.agencyApproval.status !== "approved" ||
    input.agencyApproval.website_version_id !== input.versionId ||
    input.agencyApproval.content_hash !== input.storedContentHash
  ) {
    failures.push({
      code: "BAD_REQUEST",
      message: "Required agency publishing authorisation is missing or invalid.",
    });
  }
  if (input.environment === "production" && !input.actorIsAgency) {
    failures.push({
      code: "FORBIDDEN",
      message: "Production publish requires agency authority.",
    });
  }

  const unique = failures.filter(
    (f, i, arr) => arr.findIndex((x) => x.message === f.message) === i,
  );
  if (unique.length) return { ok: false, failures: unique };
  return { ok: true };
}
