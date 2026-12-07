import { describe, expect, it } from "vitest";
import { buildWorkflowEnvelope } from "@/lib/n8n/envelope";
import { WORKFLOW_ENVELOPE_SCHEMA_VERSION } from "@/types/n8n";

describe("buildWorkflowEnvelope", () => {
  it("creates a validated standard envelope", () => {
    const envelope = buildWorkflowEnvelope({
      eventType: "health.check",
      idempotencyKey: "idem-health-001",
      payload: { ping: true },
      clientId: "11111111-1111-4111-8111-111111111111",
      projectId: null,
      jobId: null,
    });

    expect(envelope.schema_version).toBe(WORKFLOW_ENVELOPE_SCHEMA_VERSION);
    expect(envelope.event_type).toBe("health.check");
    expect(envelope.idempotency_key).toBe("idem-health-001");
    expect(envelope.payload).toEqual({ ping: true });
    expect(envelope.event_id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
  });
});
