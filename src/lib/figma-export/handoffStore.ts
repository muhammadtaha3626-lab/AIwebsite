import "server-only";

import { getSupabaseServiceClient } from "@/lib/supabase/server";
import {
  claimHandoff,
  emptyWatchState,
  publishToOpenPlugin,
  touchWatcher,
  type Handoff,
  type WatchState,
} from "./handoff";

const WATCH_KEY = "figma_website_importer_watch";
const HANDOFF_KEY = "figma_website_importer_handoff";

type SettingsRow = { integration_key: string; config?: unknown };

function watchersFrom(config: unknown): Record<string, number> {
  if (!config || typeof config !== "object") return {};
  const raw = (config as { watchers?: unknown }).watchers;
  if (!raw || typeof raw !== "object") return {};
  const watchers: Record<string, number> = {};
  for (const [id, seen] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof seen === "number") watchers[id] = seen;
  }
  return watchers;
}

function handoffFrom(config: unknown): Handoff | null {
  if (!config || typeof config !== "object") return null;
  const handoff = (config as { handoff?: unknown }).handoff;
  if (!handoff || typeof handoff !== "object") return null;
  const row = handoff as Partial<Handoff>;
  if (!row.importerId || !row.exportToken || !row.expiresAt || !row.projectName) return null;
  return {
    importerId: row.importerId,
    exportToken: row.exportToken,
    expiresAt: row.expiresAt,
    projectName: row.projectName,
  };
}

async function readConfig(key: string): Promise<unknown> {
  const supabase = getSupabaseServiceClient();
  const { data } = await supabase
    .from("integration_settings")
    .select("config")
    .eq("integration_key", key)
    .maybeSingle();
  return (data as SettingsRow | null)?.config ?? null;
}

async function writeConfig(key: string, displayName: string, config: WatchState | { handoff: Handoff | null }) {
  const supabase = getSupabaseServiceClient();
  const payload = {
    integration_key: key,
    display_name: displayName,
    status: "configured" as const,
    config,
  };
  const { data } = await supabase
    .from("integration_settings")
    .select("integration_key")
    .eq("integration_key", key)
    .maybeSingle();
  if (data) {
    await supabase.from("integration_settings").update(payload).eq("integration_key", key);
    return;
  }
  await supabase.from("integration_settings").insert(payload);
}

export async function recordWatcher(importerId: string, now: number): Promise<void> {
  const watchers = watchersFrom(await readConfig(WATCH_KEY));
  const next = touchWatcher({ watchers, handoff: null }, importerId, now);
  await writeConfig(WATCH_KEY, "Figma importer watchers", { watchers: next.watchers, handoff: null });
}

export async function giveHandoff(
  handoff: Handoff,
  now: number,
): Promise<boolean> {
  const state = emptyWatchState();
  state.watchers = watchersFrom(await readConfig(WATCH_KEY));
  const published = publishToOpenPlugin(state, handoff, now);
  if (!published.delivered || !published.state.handoff) return false;
  await writeConfig(HANDOFF_KEY, "Figma importer handoff", { handoff: published.state.handoff });
  return true;
}

export async function takeHandoff(importerId: string, now: number): Promise<Handoff | null> {
  const state: WatchState = {
    watchers: {},
    handoff: handoffFrom(await readConfig(HANDOFF_KEY)),
  };
  const claimed = claimHandoff(state, importerId, now);
  if (!claimed.handoff) return null;
  await writeConfig(HANDOFF_KEY, "Figma importer handoff", { handoff: null });
  return claimed.handoff;
}
