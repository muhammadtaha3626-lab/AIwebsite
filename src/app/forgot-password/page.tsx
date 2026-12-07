import { AuthFooterLink, AuthForm } from "@/features/auth/AuthForm";
import { AuthPageShell } from "@/features/auth/AuthPageShell";
import { forgotPasswordAction } from "@/features/auth/actions";
import { isSupabaseConfigured } from "@/config/env";

export default function ForgotPasswordPage() {
  const configured = isSupabaseConfigured();

  return (
    <AuthPageShell
      configured={configured}
      notConfiguredMessage={
        <>
          Supabase is <strong>not_configured</strong>.
        </>
      }
    >
      <AuthForm
        title="Password recovery"
        subtitle="We will email a recovery link when the account exists."
        action={forgotPasswordAction}
        submitLabel="Send recovery email"
        fields={[
          {
            name: "email",
            label: "Email",
            type: "email",
            placeholder: "you@company.com",
            autoComplete: "email",
          },
        ]}
        footer={
          <AuthFooterLink href="/login">Back to sign in</AuthFooterLink>
        }
      />
    </AuthPageShell>
  );
}
