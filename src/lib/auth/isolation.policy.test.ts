import { describe, expect, it } from "vitest";
import {
  canAccessAgencyPath,
  isAgencyInternalPath,
  isClientRole,
} from "./roles";

/**
 * Documents Client A vs Client B isolation expectations enforced by RLS + route guards.
 * Live SQL assertions: supabase/tests/client_isolation.sql and rls_isolation_scenario.md
 */
describe("client isolation policy contract", () => {
  it("client role cannot access agency console paths", () => {
    expect(isClientRole("client")).toBe(true);
    expect(canAccessAgencyPath("client")).toBe(false);
  });

  it("clients are blocked from workflow logs and integration settings routes", () => {
    expect(isAgencyInternalPath("/automations")).toBe(true);
    expect(isAgencyInternalPath("/settings")).toBe(true);
  });

  it("agency roles retain console access", () => {
    expect(canAccessAgencyPath("agency_admin")).toBe(true);
    expect(canAccessAgencyPath("agency_staff")).toBe(true);
  });
});
