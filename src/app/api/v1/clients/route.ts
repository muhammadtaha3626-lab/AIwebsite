import { jsonError, jsonOk } from "@/lib/api/response";
import { requireAgencySession } from "@/lib/api/agencyGuard";
import {
  createClientBodySchema,
  listClientsQuerySchema,
} from "@/lib/clients/schemas";
import { createClient, listClients } from "@/services/clients/clientService";

export async function GET(request: Request) {
  try {
    await requireAgencySession();
    const url = new URL(request.url);
    const query = listClientsQuerySchema.parse({
      q: url.searchParams.get("q") ?? undefined,
      status: url.searchParams.get("status") ?? undefined,
      provisioningStatus:
        url.searchParams.get("provisioningStatus") ?? undefined,
      page: url.searchParams.get("page") ?? undefined,
      pageSize: url.searchParams.get("pageSize") ?? undefined,
    });

    const result = await listClients(query);
    return jsonOk(result);
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireAgencySession();
    const body = createClientBodySchema.parse(await request.json());
    const result = await createClient({
      email: body.email,
      displayName: body.displayName,
      actor: session,
    });

    return jsonOk(
      {
        id: result.client.id,
        email: result.client.email,
        displayName: result.client.display_name,
        status: result.client.status,
        provisioningStatus: result.client.provisioning_status,
        googleDriveFolderId: result.client.google_drive_folder_id,
        provisioning: result.provisioning,
      },
      { status: 201 },
    );
  } catch (error) {
    return jsonError(error);
  }
}
