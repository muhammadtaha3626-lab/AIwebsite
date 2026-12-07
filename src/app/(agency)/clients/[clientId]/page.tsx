"use client";

import { use } from "react";
import { ClientProfileView } from "@/features/clients/ClientProfileView";

export default function ClientProfilePage({
  params,
}: {
  params: Promise<{ clientId: string }>;
}) {
  const { clientId } = use(params);
  return <ClientProfileView clientId={clientId} />;
}
