import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonError, jsonOk } from "@/lib/api/response";
import { AppError } from "@/lib/errors";
import {
  currentUserId,
  loadConceptAsUser,
  loadConceptForToken,
  userCanAccessClient,
} from "@/lib/figma-export/loadConcept";
import { createPublicImageFetcher } from "@/lib/figma-export/images";
import { giveHandoff, recordWatcher, takeHandoff } from "@/lib/figma-export/handoffStore";
import { authorizeExport, createExport, readExport } from "@/lib/figma-export/service";
import { exportSecret } from "@/lib/figma-export/token";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bodySchema = z.object({
  conceptId: z.string().uuid().optional(),
  exportToken: z.string().min(20).max(4000).optional(),
  watchId: z.string().uuid().optional(),
});

function withCors(response: NextResponse) {
  response.headers.set("Access-Control-Allow-Origin", "*");
  response.headers.set(
    "Access-Control-Allow-Headers",
    "Content-Type, Authorization, ngrok-skip-browser-warning",
  );
  response.headers.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  response.headers.set("Cache-Control", "no-store");
  return response;
}

function bearerToken(request: Request): string | null {
  const header = request.headers.get("authorization") || "";
  const match = header.match(/^Bearer\s+(\S+)$/i);
  if (match?.[1]) return match[1].trim();
  const token = new URL(request.url).searchParams.get("token");
  return token?.trim() || null;
}

async function readWithToken(token: string) {
  return readExport({
    token,
    secret: exportSecret(),
    load: loadConceptForToken,
    fetchImage: createPublicImageFetcher(),
  });
}

export function OPTIONS() {
  return withCors(new NextResponse(null, { status: 204 }));
}

export async function GET(request: Request) {
  try {
    const token = bearerToken(request);
    if (!token) {
      throw new AppError("UNAUTHORIZED", "Export token required.");
    }
    return withCors(jsonOk(await readWithToken(token)));
  } catch (error) {
    return withCors(jsonError(error));
  }
}

export async function POST(request: Request) {
  try {
    let raw: unknown;
    try {
      raw = await request.json();
    } catch {
      throw new AppError("BAD_REQUEST", "Request body must be JSON.");
    }
    const body = bodySchema.parse(raw);
    const kinds = [body.conceptId, body.exportToken, body.watchId].filter(Boolean).length;
    if (kinds !== 1) {
      throw new AppError(
        "BAD_REQUEST",
        "Provide a conceptId, an export token, or a watch id.",
      );
    }
    if (body.exportToken) {
      return withCors(jsonOk(await readWithToken(body.exportToken)));
    }
    if (body.watchId) {
      const now = Date.now();
      await recordWatcher(body.watchId, now);
      const handoff = await takeHandoff(body.watchId, now);
      if (!handoff) return withCors(jsonOk({ waiting: true }));
      return withCors(
        jsonOk({
          waiting: false,
          exportToken: handoff.exportToken,
          projectName: handoff.projectName,
          expiresAt: handoff.expiresAt,
          appOrigin: new URL(request.url).origin,
        }),
      );
    }

    const userId = await currentUserId();
    const concept = userId ? await loadConceptAsUser(body.conceptId!) : null;
    const allowed = concept ? await userCanAccessClient(concept.clientId) : false;
    const authorized = authorizeExport({ userId, concept, allowed });
    const job = createExport({
      concept: authorized,
      userId: userId!,
      secret: exportSecret(),
      appOrigin: new URL(request.url).origin,
    });
    let delivered = false;
    let deliveryError: string | null = null;
    try {
      delivered = await giveHandoff(
        {
          importerId: "",
          exportToken: job.exportToken,
          expiresAt: job.expiresAt,
          projectName: job.projectName,
        },
        Date.now(),
      );
    } catch (error) {
      delivered = false;
      deliveryError = error instanceof Error ? error.message : "Could not reach the open plugin.";
    }
    return withCors(jsonOk({ ...job, delivered, deliveryError }));
  } catch (error) {
    return withCors(jsonError(error));
  }
}
