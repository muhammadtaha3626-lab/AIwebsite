import { redirect } from "next/navigation";

/** Legacy Phase 1 path — agency console now lives at /dashboard. */
export default function LegacyAdminRedirect() {
  redirect("/dashboard");
}
