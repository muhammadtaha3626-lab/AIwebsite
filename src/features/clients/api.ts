import type { ApiErrorBody, ClientListResponse, ClientRecord } from "./types";

async function parseJson<T>(response: Response): Promise<T> {
  const body = (await response.json()) as T & ApiErrorBody;
  if (!response.ok) {
    throw new Error(body.error?.message ?? `Request failed (${response.status})`);
  }
  return body;
}

export async function fetchClients(params: {
  q: string;
  status: string;
  page: number;
  pageSize: number;
}): Promise<ClientListResponse> {
  const search = new URLSearchParams();
  if (params.q) search.set("q", params.q);
  if (params.status) search.set("status", params.status);
  search.set("page", String(params.page));
  search.set("pageSize", String(params.pageSize));
  const response = await fetch(`/api/v1/clients?${search.toString()}`, {
    credentials: "same-origin",
  });
  return parseJson<ClientListResponse>(response);
}

export async function createClient(input: {
  email: string;
  displayName?: string;
}) {
  const response = await fetch("/api/v1/clients", {
    method: "POST",
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
  return parseJson<{
    id: string;
    email: string;
    provisioningStatus: string;
    provisioning: { status: string; workflowRunId?: string };
  }>(response);
}

export async function updateClient(
  clientId: string,
  input: { email?: string; displayName?: string | null },
) {
  const response = await fetch(`/api/v1/clients/${clientId}`, {
    method: "PATCH",
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
  return parseJson<{ client: ClientRecord }>(response);
}

export async function archiveClient(clientId: string) {
  const response = await fetch(`/api/v1/clients/${clientId}/archive`, {
    method: "POST",
    credentials: "same-origin",
  });
  return parseJson<{ client: ClientRecord }>(response);
}

export async function fetchClientProfile(clientId: string) {
  const response = await fetch(`/api/v1/clients/${clientId}/profile`, {
    credentials: "same-origin",
  });
  return parseJson<Record<string, unknown>>(response);
}

export async function createProject(clientId: string, name: string) {
  const response = await fetch(`/api/v1/clients/${clientId}/projects`, {
    method: "POST",
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name }),
  });
  return parseJson<{ project: { id: string; name: string; status: string } }>(
    response,
  );
}
