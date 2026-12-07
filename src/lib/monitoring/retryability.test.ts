import { describe, expect, it } from "vitest";
import {
  canRetryWorkflowRun,
  isWebhookTriggeredWorkflowKey,
} from "./retryability";

const KNOWN = new Set([
  "aiwp/integration-health-monitor",
  "aiwp/dispatcher",
  "aiwp/health-check",
]);

describe("isWebhookTriggeredWorkflowKey", () => {
  it("accepts known webhook paths", () => {
    expect(
      isWebhookTriggeredWorkflowKey("aiwp/integration-health-monitor", KNOWN),
    ).toBe(true);
  });

  it("rejects error-handler and unknown keys", () => {
    expect(isWebhookTriggeredWorkflowKey("00-error-handler", KNOWN)).toBe(
      false,
    );
    expect(isWebhookTriggeredWorkflowKey("aiwp/missing", KNOWN)).toBe(false);
    expect(isWebhookTriggeredWorkflowKey("", KNOWN)).toBe(false);
  });
});

describe("canRetryWorkflowRun", () => {
  it("allows a failed webhook run under the attempt bound", () => {
    expect(
      canRetryWorkflowRun({
        status: "failed",
        attemptCount: 1,
        maxAttempts: 3,
        workflowKey: "aiwp/health-check",
        knownWebhookPaths: KNOWN,
      }),
    ).toEqual({ ok: true });
  });

  it("blocks retry when bound is reached", () => {
    const result = canRetryWorkflowRun({
      status: "failed",
      attemptCount: 3,
      maxAttempts: 3,
      workflowKey: "aiwp/health-check",
      knownWebhookPaths: KNOWN,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toContain("Retry bound reached");
    }
  });

  it("blocks retry of 00-error-handler orphan rows", () => {
    const result = canRetryWorkflowRun({
      status: "failed",
      attemptCount: 0,
      maxAttempts: 3,
      workflowKey: "00-error-handler",
      knownWebhookPaths: KNOWN,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toMatch(/not webhook-triggered/i);
    }
  });
});
