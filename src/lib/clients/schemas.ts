import { z } from "zod";
import { clientEmailSchema } from "./email";

export const clientStatusSchema = z.enum(["active", "archived", "pending"]);
export const provisioningStatusSchema = z.enum([
  "not_started",
  "queued",
  "provisioning",
  "ready",
  "failed",
  "not_configured",
]);

export const createClientBodySchema = z.object({
  email: clientEmailSchema,
  displayName: z.string().trim().min(1).max(200).optional().nullable(),
});

export const updateClientBodySchema = z
  .object({
    email: clientEmailSchema.optional(),
    displayName: z.string().trim().min(1).max(200).optional().nullable(),
    status: clientStatusSchema.optional(),
  })
  .refine(
    (value) =>
      value.email !== undefined ||
      value.displayName !== undefined ||
      value.status !== undefined,
    { message: "At least one field is required" },
  );

export const listClientsQuerySchema = z.object({
  q: z.string().trim().optional().default(""),
  status: clientStatusSchema.optional(),
  provisioningStatus: provisioningStatusSchema.optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(10),
});

export const createProjectBodySchema = z.object({
  name: z.string().trim().min(1).max(200),
});

export const updateProjectBodySchema = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  status: z.enum(["active", "paused", "archived"]).optional(),
});
