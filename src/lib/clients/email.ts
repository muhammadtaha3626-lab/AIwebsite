import { z } from "zod";

/** Lowercase + trim — matches DB generated `email_normalized`. */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export const clientEmailSchema = z
  .string()
  .trim()
  .min(3)
  .email()
  .transform((value) => normalizeEmail(value));

export function parseClientEmail(email: string): string {
  return clientEmailSchema.parse(email);
}
