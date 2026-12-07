import { normalizeEmail } from "@/lib/clients/email";

export type ParticipantHint = {
  email?: string | null;
  name?: string | null;
  externalId?: string | null;
};

export type ClientMatchCandidate = {
  id: string;
  email: string;
  email_normalized: string;
  display_name: string | null;
};

export type MatchResult =
  | {
      confidence: "exact";
      clientId: string;
      rationale: { matchedEmails: string[] };
    }
  | {
      confidence: "ambiguous";
      clientIds: string[];
      rationale: { matchedEmails: string[]; note: string };
    }
  | {
      confidence: "unmatched";
      rationale: { note: string; titleIgnored: true };
    };

/**
 * Match verified participant emails to known clients.
 * Never uses meeting title as identity.
 */
export function matchClientsFromParticipants(
  participants: ParticipantHint[],
  clients: ClientMatchCandidate[],
): MatchResult {
  const byEmail = new Map(
    clients.map((c) => [c.email_normalized, c] as const),
  );
  const matched = new Map<string, string>();

  for (const participant of participants) {
    if (!participant.email) continue;
    const email = normalizeEmail(participant.email);
    const client = byEmail.get(email);
    if (client) {
      matched.set(client.id, email);
    }
  }

  const clientIds = [...matched.keys()];
  if (clientIds.length === 1) {
    return {
      confidence: "exact",
      clientId: clientIds[0]!,
      rationale: { matchedEmails: [...matched.values()] },
    };
  }
  if (clientIds.length > 1) {
    return {
      confidence: "ambiguous",
      clientIds,
      rationale: {
        matchedEmails: [...matched.values()],
        note: "Multiple verified participant emails matched different clients.",
      },
    };
  }

  return {
    confidence: "unmatched",
    rationale: {
      note: "No verified participant email matched a known client. Meeting title was not used.",
      titleIgnored: true,
    },
  };
}
