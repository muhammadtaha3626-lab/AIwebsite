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
import { ingestElementorSave } from "@/services/sync/syncService";

const bodySchema = z.object({
  siteId: z.string().min(1),
  projectId: z.string().uuid(),
  websiteId: z.string().uuid().optional().nullable(),
  baseVersionId: z.string().uuid(),
  contentHash: z.string().optional().nullable(),
  components: z
    .array(
      z.object({
        id: z.string(),
        type: z.string(),
        data: z.unknown().optional(),
      }),
    )
    .default([]),
  elementorData: z.unknown(),
  platformIdMap: z.record(z.string(), z.string()).optional(),
  editorIdentity: z
    .object({
      source: z.literal("elementor").default("elementor"),
      wpUserId: z.number().optional().nullable(),
      wpUserLogin: z.string().optional().nullable(),
      siteKey: z.string().optional().nullable(),
    })
    .optional(),
  idempotencyKey: z.string().min(8).max(200),
  suppressToken: z.string().uuid().optional().nullable(),
});

/**
 * Signed Elementor save webhook from WordPress plugin.
 * Supported components only — not universal bidirectional compatibility.
 */
export async function POST(request: Request) {
  try {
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
      scope: "elementor.save",
      replayKey: body.idempotencyKey,
      correlationId: request.headers.get(CORRELATION_HEADER) ?? undefined,
    });

    const result = await ingestElementorSave({
      siteKey: body.siteId,
      projectId: body.projectId,
      websiteId: body.websiteId,
      baseVersionId: body.baseVersionId,
      contentHash: body.contentHash,
      components: body.components,
      elementorData: body.elementorData,
      platformIdMap: body.platformIdMap,
      editorIdentity: body.editorIdentity
        ? { ...body.editorIdentity, source: "elementor" }
        : { source: "elementor", siteKey: body.siteId },
      idempotencyKey: body.idempotencyKey,
      suppressToken: body.suppressToken,
    });

    return jsonOk(result, { status: 202 });
  } catch (error) {
    return jsonError(error);
  }
}
