import { z } from "zod";
import { jsonError, jsonOk } from "@/lib/api/response";
import { requireAgencySession } from "@/lib/api/agencyGuard";
import { requirePortalSession } from "@/lib/api/portalGuard";
import { getSessionUser } from "@/lib/auth/session";
import { isAgencyRole, isClientRole } from "@/lib/auth/roles";
import {
  getDesignConcept,
  listDesignConceptMessages,
  reviseDesignConcept,
} from "@/services/design/designConceptService";
import { AppError } from "@/lib/errors";

const bodySchema = z.object({
  message: z.string().min(1).max(5000),
  contentHash: z.string().min(16).max(128),
});

type Params = { params: Promise<{ conceptId: string }> };

async function resolveActor(conceptClientId: string) {
  const session = await getSessionUser();
  if (!session) {
    throw new AppError("UNAUTHORIZED", "Authentication required.");
  }

  let actorUserId = session.id;
  let clientId = conceptClientId;

  if (isAgencyRole(session.role)) {
    await requireAgencySession();
  } else if (isClientRole(session.role)) {
    const portal = await requirePortalSession();
    if (portal.clientId !== conceptClientId) {
      throw new AppError(
        "FORBIDDEN",
        "Design concept belongs to another client.",
      );
    }
    clientId = portal.clientId;
    actorUserId = portal.id;
  } else {
    throw new AppError("FORBIDDEN", "Design revision not allowed.");
  }

  return { actorUserId, clientId };
}

export async function GET(_request: Request, { params }: Params) {
  try {
    const { conceptId } = await params;
    const concept = await getDesignConcept(conceptId);
    const { clientId } = await resolveActor(concept.client_id);
    const messages = await listDesignConceptMessages({
      conceptId,
      clientId,
    });
    return jsonOk({ items: messages, conceptId });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request, { params }: Params) {
  try {
    const { conceptId } = await params;
    const body = bodySchema.parse(await request.json());
    const concept = await getDesignConcept(conceptId);
    const { actorUserId, clientId } = await resolveActor(concept.client_id);

    const result = await reviseDesignConcept({
      conceptId,
      clientId,
      actorUserId,
      message: body.message,
      expectedContentHash: body.contentHash,
    });

    return jsonOk({
      item: result.revisionConcept,
      parent: result.parentConcept,
      message: result.message,
      messages: result.messages,
      triggered: result.triggered,
      wasApproved: result.wasApproved,
      notice:
        result.revisionConcept.status === "ready"
          ? "Design updated. The preview should show your change now."
          : result.wasApproved
            ? result.triggered
              ? "Revision queued for the Cursor design agent. Design moved back to pending approval."
              : "Revision saved, but the Cursor design agent was not reached."
            : result.triggered
              ? "Revision queued for the Cursor design agent."
              : "Revision saved, but the Cursor design agent was not reached.",
    });
  } catch (error) {
    return jsonError(error);
  }
}
