import "server-only";

import { AppError } from "@/lib/errors";
import { getSupabaseServiceClient } from "@/lib/supabase/server";
import { WATCH_TTL_MS, type Handoff } from "./handoff";

const WATCH_ACTION = "figma.plugin.watch";
const HANDOFF_ACTION = "figma.plugin.handoff";

type LogRow = {
  id: string;
  resource_id: string | null;
  metadata: unknown;
  created_at?: string;
};

function seenAt(row: LogRow): number {
  const metadata = row.metadata;
  if (metadata && typeof metadata === "object" && typeof (metadata as { seenAt?: unknown }).seenAt === "number") {
    return (metadata as { seenAt: number }).seenAt;
  }
  return row.created_at ? Date.parse(row.created_at) || 0 : 0;
}

function asHandoff(metadata: unknown): (Handoff & { claimed?: boolean }) | null {
  if (!metadata || typeof metadata !== "object") return null;
  const row = metadata as Partial<Handoff> & { claimed?: boolean };
  if (!row.importerId || !row.exportToken || !row.expiresAt || !row.projectName) return null;
  return {
    importerId: row.importerId,
    exportToken: row.exportToken,
    expiresAt: row.expiresAt,
    projectName: row.projectName,
    claimed: row.claimed === true,
  };
}

function fail(error: { message?: string } | null, message: string): void {
  if (!error) return;
  throw new AppError("INTERNAL", message, { cause: error });
}

export async function recordWatcher(importerId: string, now: number): Promise<void> {
  const supabase = getSupabaseServiceClient();
  const { data, error } = await supabase
    .from("audit_logs")
    .select("id")
    .eq("action", WATCH_ACTION)
    .eq("resource_id", importerId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  fail(error, "Could not register the open plugin.");
  const metadata = { seenAt: now };
  if (data) {
    const updated = await supabase
      .from("audit_logs")
      .update({ metadata })
      .eq("id", (data as LogRow).id);
    fail(updated.error, "Could not register the open plugin.");
    return;
  }
  const inserted = await supabase.from("audit_logs").insert({
    action: WATCH_ACTION,
    resource_type: "figma_plugin",
    resource_id: importerId,
    metadata,
  });
  fail(inserted.error, "Could not register the open plugin.");
}

export async function giveHandoff(handoff: Handoff, now: number): Promise<boolean> {
  const supabase = getSupabaseServiceClient();
  const { data, error } = await supabase
    .from("audit_logs")
    .select("resource_id, metadata, created_at")
    .eq("action", WATCH_ACTION)
    .order("created_at", { ascending: false })
    .limit(20);
  fail(error, "Could not find the open plugin.");
  let importerId: string | null = null;
  let newest = 0;
  for (const row of (data ?? []) as LogRow[]) {
    const seen = seenAt(row);
    if (now - seen > WATCH_TTL_MS || !row.resource_id) continue;
    if (seen >= newest) {
      newest = seen;
      importerId = row.resource_id;
    }
  }
  if (!importerId) return false;
  const inserted = await supabase.from("audit_logs").insert({
    action: HANDOFF_ACTION,
    resource_type: "figma_plugin",
    resource_id: importerId,
    metadata: { ...handoff, importerId, claimed: false },
  });
  fail(inserted.error, "Could not send the design to Figma.");
  return true;
}

export async function takeHandoff(importerId: string, now: number): Promise<Handoff | null> {
  const supabase = getSupabaseServiceClient();
  const { data, error } = await supabase
    .from("audit_logs")
    .select("id, metadata")
    .eq("action", HANDOFF_ACTION)
    .eq("resource_id", importerId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  fail(error, "Could not collect the export.");
  const row = data as LogRow | null;
  const handoff = asHandoff(row?.metadata);
  if (!row || !handoff || handoff.claimed) return null;
  if (Date.parse(handoff.expiresAt) <= now) return null;
  const updated = await supabase
    .from("audit_logs")
    .update({ metadata: { ...handoff, claimed: true } })
    .eq("id", row.id);
  fail(updated.error, "Could not collect the export.");
  return handoff;
}
