import { z } from "zod";
import { jsonError, jsonOk } from "@/lib/api/response";
import { AppError } from "@/lib/errors";
import {
  CORRELATION_HEADER,
  SIGNATURE_HEADER,
  TIMESTAMP_HEADER,
  assertFreshTimestamp,
  verifySignature,
} from "@/lib/n8n/signing";
import { getN8nConfig, isN8nConfigured } from "@/lib/n8n/config";
import { claimReplayKey } from "@/lib/n8n/replay";
import {
  handleProviderTranscriptEvent,
  type TranscriptProvider,
} from "@/services/transcripts/providerWebhookService";

type Params = { params: Promise<{ provider: string }> };

const bodySchema = z.object({
  externalMeetingId: z.string().min(1),
  title: z.string().optional().nullable(),
  meetingAt: z.string().datetime().optional().nullable(),
  participants: z
    .array(
      z.object({
        email: z.string().email().optional().nullable(),
        name: z.string().optional().nullable(),
        externalId: z.string().optional().nullable(),
      }),
    )
    .default([]),
  transcriptAvailable: z.boolean(),
  externalTranscriptRef: z.string().optional().nullable(),
});

const PROVIDERS = new Set(["google_meet", "zoom", "teams"]);

/**
 * Signed provider webhook. Automatic retrieval remains not_configured until
 * live permissions are verified in integration_settings.
 */
export async function POST(request: Request, { params }: Params) {
  try {
    const { provider: raw } = await params;
    if (!PROVIDERS.has(raw)) {
      throw new AppError("BAD_REQUEST", `Unknown provider: ${raw}`);
    }
    const provider = raw as TranscriptProvider;

    if (!isN8nConfigured()) {
      throw new AppError("NOT_CONFIGURED", "Webhook HMAC is not_configured.");
    }

    const rawBody = await request.text();
    const signature = request.headers.get(SIGNATURE_HEADER);
    const timestamp = request.headers.get(TIMESTAMP_HEADER);
    if (!signature || !timestamp) {
      throw new AppError("UNAUTHORIZED", "Missing signature or timestamp.");
    }

    try {
      assertFreshTimestamp(timestamp);
    } catch {
      throw new AppError("UNAUTHORIZED", "Timestamp outside skew window.");
    }

    const config = getN8nConfig();
    const ok = verifySignature({
      secret: config.hmacSecret,
      timestamp,
      rawBody,
      signature,
    });
    if (!ok) {
      throw new AppError("UNAUTHORIZED", "Invalid webhook signature.");
    }

    const body = bodySchema.parse(JSON.parse(rawBody));
    await claimReplayKey({
      scope: `transcripts.${provider}`,
      replayKey: `${body.externalMeetingId}:${body.transcriptAvailable}:${body.externalTranscriptRef ?? "none"}`,
      correlationId: request.headers.get(CORRELATION_HEADER) ?? undefined,
    });

    const result = await handleProviderTranscriptEvent({
      provider,
      externalMeetingId: body.externalMeetingId,
      title: body.title,
      meetingAt: body.meetingAt,
      participants: body.participants,
      transcriptAvailable: body.transcriptAvailable,
      externalTranscriptRef: body.externalTranscriptRef,
    });

    return jsonOk(result, { status: 202 });
  } catch (error) {
    return jsonError(error);
  }
}
