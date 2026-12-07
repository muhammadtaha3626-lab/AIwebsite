import { jsonError, jsonOk } from "@/lib/api/response";
import { requireAgencySession } from "@/lib/api/agencyGuard";
import { updateClientBodySchema } from "@/lib/clients/schemas";
import { getClient, updateClient } from "@/services/clients/clientService";

type Params = { params: Promise<{ clientId: string }> };

export async function GET(_request: Request, { params }: Params) {
  try {
    await requireAgencySession();
    const { clientId } = await params;
    const client = await getClient(clientId);
    return jsonOk({ client });
  } catch (error) {
    return jsonError(error);
  }
}

export async function PATCH(request: Request, { params }: Params) {
  try {
    const session = await requireAgencySession();
    const { clientId } = await params;
    const body = updateClientBodySchema.parse(await request.json());
    const client = await updateClient({
      clientId,
      email: body.email,
      displayName: body.displayName,
      status: body.status,
      actor: session,
    });
    return jsonOk({ client });
  } catch (error) {
    return jsonError(error);
  }
}
