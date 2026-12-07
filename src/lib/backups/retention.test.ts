import { describe, expect, it } from "vitest";
import { assertDeletionAllowed, canAutoDeleteBackups } from "./retention";

describe("backup retention gate", () => {
  it("blocks deletion without a policy", () => {
    expect(canAutoDeleteBackups(null)).toBe(false);
    const r = assertDeletionAllowed(null);
    expect(r.ok).toBe(false);
  });

  it("blocks deletion when policy is not approved", () => {
    const policy = {
      id: "p1",
      approved: false,
      daily_keep: 30,
      monthly_keep: 12,
    };
    expect(canAutoDeleteBackups(policy)).toBe(false);
    const r = assertDeletionAllowed(policy);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/not approved/i);
  });

  it("allows deletion only after explicit approval", () => {
    const policy = {
      id: "p1",
      approved: true,
      daily_keep: 30,
      monthly_keep: 12,
    };
    expect(canAutoDeleteBackups(policy)).toBe(true);
    expect(assertDeletionAllowed(policy)).toEqual({ ok: true });
  });
});
