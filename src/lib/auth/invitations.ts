import "server-only";

import { createHash, randomBytes } from "node:crypto";
import { AppError } from "@/lib/errors";
import { getSupabaseServiceClient } from "@/lib/supabase/server";
import type { AppRole, Database } from "@/types/database";

type Invitation = Database["public"]["Tables"]["invitations"]["Row"];

export function hashInviteToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function createInviteToken(): string {
  return randomBytes(32).toString("hex");
}

export async function createInvitation(input: {
  email: string;
  role: AppRole;
  clientId?: string | null;
  invitedBy?: string | null;
  expiresInHours?: number;
}) {
  if (input.role === "client" && !input.clientId) {
    throw new AppError("BAD_REQUEST", "Client invitations require clientId.");
  }

  const token = createInviteToken();
  const tokenHash = hashInviteToken(token);
  const expiresAt = new Date(
    Date.now() + (input.expiresInHours ?? 72) * 60 * 60 * 1000,
  ).toISOString();

  const supabase = getSupabaseServiceClient();
  const { data, error } = await supabase
    .from("invitations")
    .insert({
      email: input.email.trim(),
      role: input.role,
      client_id: input.clientId ?? null,
      token_hash: tokenHash,
      invited_by: input.invitedBy ?? null,
      expires_at: expiresAt,
    })
    .select("*")
    .single();

  if (error || !data) {
    throw new AppError("INTERNAL", "Failed to create invitation.", {
      cause: error,
    });
  }

  return { invitation: data as Invitation, token };
}

export async function acceptInvitation(input: {
  token: string;
  userId: string;
  email: string;
  fullName?: string;
}) {
  const supabase = getSupabaseServiceClient();
  const tokenHash = hashInviteToken(input.token);

  const { data: invitation, error } = await supabase
    .from("invitations")
    .select("*")
    .eq("token_hash", tokenHash)
    .is("accepted_at", null)
    .is("revoked_at", null)
    .maybeSingle();

  const typed = invitation as Invitation | null;

  if (error || !typed) {
    throw new AppError("NOT_FOUND", "Invitation not found or already used.");
  }

  if (new Date(typed.expires_at).getTime() < Date.now()) {
    throw new AppError("BAD_REQUEST", "Invitation has expired.");
  }

  if (typed.email_normalized !== input.email.trim().toLowerCase()) {
    throw new AppError("FORBIDDEN", "Invitation email mismatch.");
  }

  const { error: profileError } = await supabase.from("profiles").upsert({
    user_id: input.userId,
    email: input.email.trim(),
    full_name: input.fullName ?? null,
    role: typed.role,
    is_active: true,
  });

  if (profileError) {
    throw new AppError("INTERNAL", "Failed to create profile.", {
      cause: profileError,
    });
  }

  if (typed.role === "client" && typed.client_id) {
    const { error: membershipError } = await supabase
      .from("client_memberships")
      .upsert({
        client_id: typed.client_id,
        user_id: input.userId,
        membership_role: "member",
      });

    if (membershipError) {
      throw new AppError("INTERNAL", "Failed to create client membership.", {
        cause: membershipError,
      });
    }
  }

  await supabase
    .from("invitations")
    .update({ accepted_at: new Date().toISOString() })
    .eq("id", typed.id);

  return typed;
}
