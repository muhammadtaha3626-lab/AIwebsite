import { z } from "zod";
import { jsonError, jsonOk } from "@/lib/api/response";
import { requireAgencySession } from "@/lib/api/agencyGuard";
import { requirePortalSession } from "@/lib/api/portalGuard";
import { getSessionUser } from "@/lib/auth/session";
import { isAgencyRole, isClientRole } from "@/lib/auth/roles";
import {
  decideDesignConcept,
  getDesignConcept,
} from "@/services/design/designConceptService";
import { AppError } from "@/lib/errors";

const bodySchema = z.object({
  decision: z.enum(["approved", "rejected"]),
  contentHash: z.string().min(16).max(128),
  feedback: z.string().max(5000).optional().nullable(),
});

type Params = { params: Promise<{ conceptId: string }> };

export async function POST(request: Request, { params }: Params) {
  try {
    const session = await getSessionUser();
    if (!session) {
      throw new AppError("UNAUTHORIZED", "Authentication required.");
    }

    const { conceptId } = await params;
    const body = bodySchema.parse(await request.json());
    const concept = await getDesignConcept(conceptId);

    let actorUserId = session.id;
    let clientId = concept.client_id;

    if (isAgencyRole(session.role)) {
      await requireAgencySession();
    } else if (isClientRole(session.role)) {
      const portal = await requirePortalSession();
      if (portal.clientId !== concept.client_id) {
        throw new AppError("FORBIDDEN", "Design concept belongs to another client.");
      }
      clientId = portal.clientId;
      actorUserId = portal.id;
    } else {
      throw new AppError("FORBIDDEN", "Design decision not allowed.");
    }

    if (body.decision === "rejected" && !body.feedback?.trim()) {
      throw new AppError(
        "BAD_REQUEST",
        "Feedback is required when rejecting a design concept.",
      );
    }

    const result = await decideDesignConcept({
      conceptId,
      clientId,
      actorUserId,
      decision: body.decision,
      feedback: body.feedback,
      expectedContentHash: body.contentHash,
    });

    return jsonOk({
      item: result.concept,
      nextProvider: result.nextProvider,
      nextProviderLabel: result.nextProviderLabel,
      regenerating: result.regenerating,
      resumedWait: result.resumedWait,
      packagingTriggered: result.packagingTriggered,
      notice:
        body.decision === "approved"
          ? result.resumedWait || result.packagingTriggered
            ? "Design approved. Other agent concepts for this meeting were superseded. AIWP 53 is packaging WordPress HTML/CSS/JS — refresh shortly."
            : "Design approved. Other agent concepts were superseded. WordPress packaging did not start — check n8n AIWP 53 logs or retry approval."
          : "Design rejected. Feedback saved. Other Claude / ChatGPT / Gemini concepts remain available to review.",
    });
  } catch (error) {
    return jsonError(error);
  }
}
