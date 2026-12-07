/**
 * Retention auto-delete is forbidden until a policy is explicitly approved.
 * Proposed defaults: 30 daily + 12 monthly (ADR-014) — never auto-applied.
 */

export type RetentionPolicySnapshot = {
  id: string;
  approved: boolean;
  daily_keep: number;
  monthly_keep: number;
};

export function canAutoDeleteBackups(
  policy: RetentionPolicySnapshot | null | undefined,
): boolean {
  return Boolean(policy?.approved);
}

export function assertDeletionAllowed(
  policy: RetentionPolicySnapshot | null | undefined,
): { ok: true } | { ok: false; reason: string } {
  if (!policy) {
    return {
      ok: false,
      reason:
        "No retention policy configured. Backups must not be deleted automatically.",
    };
  }
  if (!policy.approved) {
    return {
      ok: false,
      reason:
        "Retention policy exists but is not approved. Automatic deletion is disabled.",
    };
  }
  return { ok: true };
}
