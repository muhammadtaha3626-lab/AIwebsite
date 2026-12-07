import { jsonError, jsonOk } from "@/lib/api/response";
import {
  CORRELATION_HEADER,
  SIGNATURE_HEADER,
  TIMESTAMP_HEADER,
} from "@/lib/n8n/signing";
import {
  handleWorkflowCallback,
  verifyAndParseCallback,
} from "@/services/n8n/n8nIntegrationService";
import { notifyWorkflowFailure } from "@/lib/n8n/notifications";

/**
 * Authenticated n8n → Next.js callback.
 * Verifies HMAC signature, timestamp skew, and replay protection.
 */
export async function POST(request: Request) {
  try {
    const rawBody = await request.text();
    const signature = request.headers.get(SIGNATURE_HEADER);
    const timestamp = request.headers.get(TIMESTAMP_HEADER);

    const callback = await verifyAndParseCallback({
      rawBody,
      signature,
      timestamp,
    });

    const result = await handleWorkflowCallback(callback);

    if (callback.status === "failed") {
      await notifyWorkflowFailure({
        workflowRunId: result.workflowRunId,
        clientId: callback.client_id,
        correlationId: callback.correlation_id,
        message: callback.error?.message ?? "Workflow reported failure",
      });
    }

    return jsonOk({
      received: true,
      workflowRunId: result.workflowRunId,
      correlationId: callback.correlation_id,
    });
  } catch (error) {
    return jsonError(error);
  }
}

export async function GET() {
  return jsonOk({
    service: "n8n-callback",
    headers: [SIGNATURE_HEADER, TIMESTAMP_HEADER, CORRELATION_HEADER],
  });
}
