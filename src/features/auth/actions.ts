"use server";

import { redirect } from "next/navigation";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { loadAccessProfile } from "@/lib/auth/accessProfile";
import { postLoginPath } from "@/lib/auth/roles";
import {
  findPendingSignupByAuthUserId,
  submitSignupRequest,
} from "@/lib/auth/signupRequests";
import { isSupabaseConfigured } from "@/config/env";
import { AppError } from "@/lib/errors";

export type AuthActionState = {
  error?: string;
  success?: string;
};

export async function loginAction(
  _prev: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  if (!isSupabaseConfigured()) {
    return { error: "Supabase is not_configured." };
  }

  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const next = String(formData.get("next") ?? "/dashboard");

  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    return { error: "Supabase is not_configured." };
  }

  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) {
    return { error: error?.message ?? "Sign-in failed." };
  }

  const access = await loadAccessProfile(data.user.id);
  if (access.status === "unavailable") {
    return { error: "Signed in, but the account profile could not be loaded." };
  }
  if (access.status !== "ready") {
    const pending = await findPendingSignupByAuthUserId(data.user.id);
    if (pending) {
      await supabase.auth.signOut();
      return {
        error:
          "Your signup is waiting for agency verification. You can sign in after an admin or staff member approves it.",
      };
    }
    return {
      error:
        "This account has no active role, so the dashboard cannot open yet.",
    };
  }

  redirect(postLoginPath(access.role, next));
}

export async function logoutAction(): Promise<void> {
  const supabase = await getSupabaseServerClient();
  if (supabase) {
    await supabase.auth.signOut();
  }
  redirect("/login");
}

export async function forgotPasswordAction(
  _prev: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  if (!isSupabaseConfigured()) {
    return { error: "Supabase is not_configured." };
  }

  const email = String(formData.get("email") ?? "").trim();
  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    return { error: "Supabase is not_configured." };
  }

  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${appUrl}/auth/callback?next=/settings`,
  });

  if (error) {
    return { error: error.message };
  }

  return {
    success: "If an account exists, a recovery email has been sent.",
  };
}

export async function registerSignupRequestAction(
  _prev: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  if (!isSupabaseConfigured()) {
    return { error: "Supabase is not_configured." };
  }

  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const fullName = String(formData.get("fullName") ?? "").trim();

  try {
    await submitSignupRequest({ email, password, fullName });
  } catch (cause) {
    const message =
      cause instanceof AppError
        ? cause.message
        : "Signup request failed. Please try again.";
    return { error: message };
  }

  return {
    success:
      "Signup submitted. An agency admin or staff member will verify your request before the account is activated.",
  };
}
