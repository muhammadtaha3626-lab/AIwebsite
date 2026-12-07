const SENSITIVE_KEY =
  /(secret|password|token|authorization|api[_-]?key|credential|cookie|payload|raw_body|hmac|private)/i;

/**
 * Produce a monitoring-safe error string — never expose workflow payloads or secrets.
 */
export function sanitiseErrorMessage(
  input: unknown,
  maxLength = 280,
): string {
  let text: string;
  if (input == null) text = "Unknown error";
  else if (typeof input === "string") text = input;
  else if (input instanceof Error) text = input.message;
  else if (typeof input === "object" && "message" in (input as object)) {
    text = String((input as { message: unknown }).message);
  } else {
    text = "Workflow failed";
  }

  text = text
    .replace(/Bearer\s+[A-Za-z0-9._\-]+/gi, "Bearer [redacted]")
    .replace(
      /(api[_-]?key|secret|token|password)\s*[:=]\s*\S+/gi,
      "$1=[redacted]",
    )
    .replace(/\b[A-Za-z0-9+/]{40,}={0,2}\b/g, "[redacted]");

  if (text.length > maxLength) {
    text = `${text.slice(0, maxLength - 1)}…`;
  }
  return text || "Workflow failed";
}

/** Strip sensitive keys from objects before any agency UI/API exposure. */
export function sanitiseForMonitoring<T extends Record<string, unknown>>(
  row: T,
): Omit<T, never> & { last_error: { message: string } | null } {
  const clone: Record<string, unknown> = { ...row };
  for (const key of Object.keys(clone)) {
    if (SENSITIVE_KEY.test(key) && key !== "last_error") {
      delete clone[key];
    }
  }
  if ("summary" in clone && clone.summary && typeof clone.summary === "object") {
    const summary = { ...(clone.summary as Record<string, unknown>) };
    for (const key of Object.keys(summary)) {
      if (SENSITIVE_KEY.test(key)) delete summary[key];
    }
    clone.summary = summary;
  }
  const last = clone.last_error;
  clone.last_error = last
    ? { message: sanitiseErrorMessage(last) }
    : null;
  return clone as Omit<T, never> & { last_error: { message: string } | null };
}

export function computeDurationMs(
  startedAt: string | null | undefined,
  finishedAt: string | null | undefined,
): number | null {
  if (!startedAt || !finishedAt) return null;
  const a = Date.parse(startedAt);
  const b = Date.parse(finishedAt);
  if (Number.isNaN(a) || Number.isNaN(b) || b < a) return null;
  return b - a;
}
