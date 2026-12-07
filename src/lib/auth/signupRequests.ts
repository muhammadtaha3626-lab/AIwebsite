import "server-only";

import { AppError } from "@/lib/errors";
import { getSupabaseServiceClient } from "@/lib/supabase/server";
import type { Database } from "@/types/database";

export type SignupRequest = Database["public"]["Tables"]["signup_requests"]["Row"];
export type AgencyNotification =
  Database["public"]["Tables"]["agency_notifications"]["Row"];

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

async function notifyAgencyStaff(input: {
  title: string;
  body: string;
  kind?: "signup_request" | "general";
  relatedSignupRequestId?: string;
}) {
  const supabase = getSupabaseServiceClient();
  const { data: staff, error } = await supabase
    .from("profiles")
    .select("user_id")
    .eq("is_active", true)
    .in("role", ["agency_admin", "agency_staff"]);

  if (error) {
    throw new AppError("INTERNAL", "Failed to load agency staff for notify.", {
      cause: error,
    });
  }

  const rows = (staff ?? []).map((row) => ({
    user_id: row.user_id as string,
    title: input.title,
    body: input.body,
    kind: input.kind ?? "signup_request",
    related_signup_request_id: input.relatedSignupRequestId ?? null,
  }));

  if (!rows.length) return;

  const { error: insertError } = await supabase
    .from("agency_notifications")
    .insert(rows);

  if (insertError) {
    throw new AppError("INTERNAL", "Failed to create agency notifications.", {
      cause: insertError,
    });
  }
}

export async function submitSignupRequest(input: {
  email: string;
  password: string;
  fullName?: string;
}): Promise<{ requestId: string }> {
  const email = input.email.trim();
  const normalized = normalizeEmail(email);
  const password = input.password;
  const fullName = input.fullName?.trim() || null;

  if (!email || !password) {
    throw new AppError("BAD_REQUEST", "Email and password are required.");
  }
  if (password.length < 8) {
    throw new AppError("BAD_REQUEST", "Use at least 8 characters for the password.");
  }

  const supabase = getSupabaseServiceClient();

  const { data: existingPending } = await supabase
    .from("signup_requests")
    .select("id")
    .eq("email_normalized", normalized)
    .eq("status", "pending")
    .maybeSingle();

  if (existingPending) {
    throw new AppError(
      "CONFLICT",
      "A signup request for this email is already pending review.",
    );
  }

  const { data: existingProfile } = await supabase
    .from("profiles")
    .select("user_id")
    .eq("email", email)
    .maybeSingle();

  if (existingProfile) {
    throw new AppError("CONFLICT", "An account with this email already exists.");
  }

  const { data: created, error: createError } =
    await supabase.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName },
    });

  if (createError || !created.user) {
    throw new AppError(
      "BAD_REQUEST",
      createError?.message ?? "Could not create signup credentials.",
      { cause: createError },
    );
  }

  const { data: request, error: insertError } = await supabase
    .from("signup_requests")
    .insert({
      email,
      full_name: fullName,
      auth_user_id: created.user.id,
      status: "pending",
    })
    .select("id")
    .single();

  if (insertError || !request) {
    await supabase.auth.admin.deleteUser(created.user.id);
    throw new AppError("INTERNAL", "Failed to store signup request.", {
      cause: insertError,
    });
  }

  await notifyAgencyStaff({
    title: "New client signup request",
    body: `${fullName ?? email} requested access and needs verification.`,
    kind: "signup_request",
    relatedSignupRequestId: request.id as string,
  });

  return { requestId: request.id as string };
}

export async function listSignupRequests(status: "pending" | "all" = "pending") {
  const supabase = getSupabaseServiceClient();
  let query = supabase
    .from("signup_requests")
    .select("*")
    .order("created_at", { ascending: false });

  if (status === "pending") {
    query = query.eq("status", "pending");
  }

  const { data, error } = await query;
  if (error) {
    throw new AppError("INTERNAL", "Failed to list signup requests.", {
      cause: error,
    });
  }
  return (data ?? []) as SignupRequest[];
}

export async function approveSignupRequest(input: {
  requestId: string;
  reviewerUserId: string;
  clientId?: string | null;
  displayName?: string | null;
}) {
  const supabase = getSupabaseServiceClient();

  const { data: request, error } = await supabase
    .from("signup_requests")
    .select("*")
    .eq("id", input.requestId)
    .maybeSingle();

  const typed = request as SignupRequest | null;
  if (error || !typed) {
    throw new AppError("NOT_FOUND", "Signup request not found.");
  }
  if (typed.status !== "pending") {
    throw new AppError("BAD_REQUEST", "Signup request is not pending.");
  }
  if (!typed.auth_user_id) {
    throw new AppError("BAD_REQUEST", "Signup request has no auth user.");
  }

  let clientId = input.clientId ?? null;

  if (!clientId) {
    const displayName =
      input.displayName?.trim() ||
      typed.full_name?.trim() ||
      typed.email.split("@")[0] ||
      "Client";

    const { data: existingClient } = await supabase
      .from("clients")
      .select("id")
      .eq("email_normalized", typed.email_normalized)
      .maybeSingle();

    if (existingClient?.id) {
      clientId = existingClient.id as string;
    } else {
      const { data: client, error: clientError } = await supabase
        .from("clients")
        .insert({
          email: typed.email,
          display_name: displayName,
          status: "active",
          provisioning_status: "not_configured",
        })
        .select("id")
        .single();

      if (clientError || !client) {
        throw new AppError("INTERNAL", "Failed to create client for signup.", {
          cause: clientError,
        });
      }
      clientId = client.id as string;
    }
  }

  const { error: profileError } = await supabase.from("profiles").upsert({
    user_id: typed.auth_user_id,
    email: typed.email,
    full_name: typed.full_name,
    role: "client",
    is_active: true,
  });

  if (profileError) {
    throw new AppError("INTERNAL", "Failed to activate client profile.", {
      cause: profileError,
    });
  }

  const { error: membershipError } = await supabase
    .from("client_memberships")
    .upsert({
      client_id: clientId,
      user_id: typed.auth_user_id,
      membership_role: "owner",
    });

  if (membershipError) {
    throw new AppError("INTERNAL", "Failed to create client membership.", {
      cause: membershipError,
    });
  }

  const { error: updateError } = await supabase
    .from("signup_requests")
    .update({
      status: "approved",
      reviewed_by: input.reviewerUserId,
      reviewed_at: new Date().toISOString(),
      client_id: clientId,
    })
    .eq("id", typed.id);

  if (updateError) {
    throw new AppError("INTERNAL", "Failed to mark signup approved.", {
      cause: updateError,
    });
  }

  return { clientId, userId: typed.auth_user_id };
}

export async function rejectSignupRequest(input: {
  requestId: string;
  reviewerUserId: string;
  reason?: string;
}) {
  const supabase = getSupabaseServiceClient();

  const { data: request, error } = await supabase
    .from("signup_requests")
    .select("*")
    .eq("id", input.requestId)
    .maybeSingle();

  const typed = request as SignupRequest | null;
  if (error || !typed) {
    throw new AppError("NOT_FOUND", "Signup request not found.");
  }
  if (typed.status !== "pending") {
    throw new AppError("BAD_REQUEST", "Signup request is not pending.");
  }

  if (typed.auth_user_id) {
    await supabase.auth.admin.deleteUser(typed.auth_user_id);
  }

  const { error: updateError } = await supabase
    .from("signup_requests")
    .update({
      status: "rejected",
      reviewed_by: input.reviewerUserId,
      reviewed_at: new Date().toISOString(),
      rejection_reason: input.reason?.trim() || null,
      auth_user_id: null,
    })
    .eq("id", typed.id);

  if (updateError) {
    throw new AppError("INTERNAL", "Failed to mark signup rejected.", {
      cause: updateError,
    });
  }
}

export async function findPendingSignupByAuthUserId(userId: string) {
  const supabase = getSupabaseServiceClient();
  const { data } = await supabase
    .from("signup_requests")
    .select("id,status")
    .eq("auth_user_id", userId)
    .eq("status", "pending")
    .maybeSingle();
  return data as Pick<SignupRequest, "id" | "status"> | null;
}

export async function listAgencyNotifications(userId: string) {
  const supabase = getSupabaseServiceClient();
  const { data, error } = await supabase
    .from("agency_notifications")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(50);

  if (error) {
    throw new AppError("INTERNAL", "Failed to list agency notifications.", {
      cause: error,
    });
  }
  return (data ?? []) as AgencyNotification[];
}

export async function markAgencyNotificationRead(input: {
  notificationId: string;
  userId: string;
}) {
  const supabase = getSupabaseServiceClient();
  const { error } = await supabase
    .from("agency_notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("id", input.notificationId)
    .eq("user_id", input.userId);

  if (error) {
    throw new AppError("INTERNAL", "Failed to mark notification read.", {
      cause: error,
    });
  }
}
