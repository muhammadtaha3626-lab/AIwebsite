import { describe, expect, it } from "vitest";
import {
  claimHandoff,
  emptyWatchState,
  publishToOpenPlugin,
  touchWatcher,
} from "./handoff";

const NOW = 1_000_000;

describe("figma plugin handoff", () => {
  it("delivers an export only to a plugin that is open", () => {
    const waiting = touchWatcher(emptyWatchState(), "11111111-1111-4111-8111-111111111111", NOW);
    const published = publishToOpenPlugin(
      waiting,
      {
        importerId: "",
        exportToken: "token",
        expiresAt: new Date(NOW + 60_000).toISOString(),
        projectName: "Taha Imports",
      },
      NOW,
    );
    expect(published.delivered).toBe(true);
    expect(published.state.handoff?.importerId).toBe("11111111-1111-4111-8111-111111111111");

    const closed = publishToOpenPlugin(emptyWatchState(), published.state.handoff!, NOW);
    expect(closed.delivered).toBe(false);
  });

  it("lets the open plugin claim the export once", () => {
    const id = "11111111-1111-4111-8111-111111111111";
    const waiting = touchWatcher(emptyWatchState(), id, NOW);
    const published = publishToOpenPlugin(
      waiting,
      {
        importerId: "",
        exportToken: "token",
        expiresAt: new Date(NOW + 60_000).toISOString(),
        projectName: "Taha Imports",
      },
      NOW,
    );
    const first = claimHandoff(published.state, id, NOW);
    expect(first.handoff?.exportToken).toBe("token");
    const second = claimHandoff(first.state, id, NOW);
    expect(second.handoff).toBeNull();
  });
});
