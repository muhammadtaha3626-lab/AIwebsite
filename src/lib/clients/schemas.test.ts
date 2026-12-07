import { describe, expect, it } from "vitest";
import {
  createClientBodySchema,
  listClientsQuerySchema,
  updateClientBodySchema,
} from "./schemas";

describe("client schemas", () => {
  it("normalises create body email", () => {
    const parsed = createClientBodySchema.parse({
      email: " New.Client@Example.com ",
      displayName: "New Client",
    });
    expect(parsed.email).toBe("new.client@example.com");
  });

  it("requires at least one update field", () => {
    expect(() => updateClientBodySchema.parse({})).toThrow();
  });

  it("defaults list pagination", () => {
    const parsed = listClientsQuerySchema.parse({});
    expect(parsed.page).toBe(1);
    expect(parsed.pageSize).toBe(10);
  });
});
