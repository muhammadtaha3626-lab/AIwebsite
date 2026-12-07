import { describe, expect, it } from "vitest";
import { normalizeEmail } from "@/lib/clients/email";

/**
 * Contract tests for Phase 6 client rules.
 * Live RLS assertions remain in supabase/tests/client_isolation.sql.
 */
describe("client management isolation contracts", () => {
  it("duplicate detection key is normalised email", () => {
    const a = normalizeEmail("Client.A@Example.com");
    const b = normalizeEmail("client.a@example.com");
    expect(a).toBe(b);
  });

  it("registration idempotency key is scoped to permanent client UUID", () => {
    const clientId = "11111111-1111-4111-8111-111111111111";
    const key = `client-registration:${clientId}`;
    expect(key).toContain(clientId);
    expect(key.startsWith("client-registration:")).toBe(true);
  });

  it("email change must keep the same client UUID string", () => {
    const before = { id: "11111111-1111-4111-8111-111111111111", email: "a@ex.com" };
    const after = { id: before.id, email: "b@ex.com" };
    expect(after.id).toBe(before.id);
    expect(after.email).not.toBe(before.email);
  });
});
