export const WATCH_TTL_MS = 45_000;

export type Handoff = {
  importerId: string;
  exportToken: string;
  expiresAt: string;
  projectName: string;
};

export type WatchState = {
  watchers: Record<string, number>;
  handoff: Handoff | null;
};

export function emptyWatchState(): WatchState {
  return { watchers: {}, handoff: null };
}

function freshWatchers(watchers: Record<string, number>, now: number): Record<string, number> {
  const next: Record<string, number> = {};
  for (const [id, seen] of Object.entries(watchers)) {
    if (now - seen <= WATCH_TTL_MS) next[id] = seen;
  }
  return next;
}

export function activeImporterId(state: WatchState, now: number): string | null {
  const watchers = freshWatchers(state.watchers, now);
  let newestId: string | null = null;
  let newestSeen = 0;
  for (const [id, seen] of Object.entries(watchers)) {
    if (seen >= newestSeen) {
      newestId = id;
      newestSeen = seen;
    }
  }
  return newestId;
}

export function touchWatcher(state: WatchState, importerId: string, now: number): WatchState {
  return {
    watchers: { ...freshWatchers(state.watchers, now), [importerId]: now },
    handoff: state.handoff,
  };
}

export function publishToOpenPlugin(
  state: WatchState,
  handoff: Handoff,
  now: number,
): { state: WatchState; delivered: boolean } {
  const importerId = activeImporterId(state, now);
  if (!importerId) {
    return { state: { watchers: freshWatchers(state.watchers, now), handoff: state.handoff }, delivered: false };
  }
  return {
    state: {
      watchers: freshWatchers(state.watchers, now),
      handoff: { ...handoff, importerId },
    },
    delivered: true,
  };
}

export function claimHandoff(
  state: WatchState,
  importerId: string,
  now: number,
): { state: WatchState; handoff: Handoff | null } {
  const current = state.handoff;
  const nextWatchers = { ...freshWatchers(state.watchers, now), [importerId]: now };
  if (!current || current.importerId !== importerId) {
    return { state: { watchers: nextWatchers, handoff: current }, handoff: null };
  }
  if (Date.parse(current.expiresAt) <= now) {
    return { state: { watchers: nextWatchers, handoff: null }, handoff: null };
  }
  return { state: { watchers: nextWatchers, handoff: null }, handoff: current };
}
