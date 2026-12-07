import { describe, expect, it } from "vitest";
import { matchClientsFromParticipants } from "./matching";

const clients = [
  {
    id: "11111111-1111-4111-8111-111111111111",
    email: "a@example.com",
    email_normalized: "a@example.com",
    display_name: "Client A",
  },
  {
    id: "22222222-2222-4222-8222-222222222222",
    email: "b@example.com",
    email_normalized: "b@example.com",
    display_name: "Client B",
  },
];

describe("participant matching", () => {
  it("exact-matches a single verified participant email", () => {
    const result = matchClientsFromParticipants(
      [{ email: "A@Example.com" }],
      clients,
    );
    expect(result.confidence).toBe("exact");
    if (result.confidence === "exact") {
      expect(result.clientId).toBe(clients[0]!.id);
    }
  });

  it("marks multiple client email hits as ambiguous", () => {
    const result = matchClientsFromParticipants(
      [{ email: "a@example.com" }, { email: "b@example.com" }],
      clients,
    );
    expect(result.confidence).toBe("ambiguous");
  });

  it("does not use meeting title and returns unmatched without emails", () => {
    const result = matchClientsFromParticipants([{ name: "Client A Kickoff" }], clients);
    expect(result.confidence).toBe("unmatched");
    if (result.confidence === "unmatched") {
      expect(result.rationale.titleIgnored).toBe(true);
    }
  });
});
