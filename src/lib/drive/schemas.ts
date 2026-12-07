import { z } from "zod";
import { DRIVE_FOLDER_KEYS } from "./constants";

export const driveFolderKeySchema = z.enum(DRIVE_FOLDER_KEYS);

export const ensureDriveBodySchema = z.object({
  forceReconcile: z.boolean().optional().default(false),
});

export const listFilesQuerySchema = z.object({
  q: z.string().trim().optional().default(""),
  folderKey: driveFolderKeySchema.optional(),
  projectId: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const uploadMetaSchema = z.object({
  fileName: z.string().trim().min(1).max(500),
  mimeType: z.string().trim().min(1).max(200).optional(),
  sizeBytes: z.coerce.number().int().nonnegative().optional(),
  folderKey: driveFolderKeySchema.default("client_profile"),
  projectId: z.string().uuid().optional().nullable(),
  purpose: z.string().trim().min(1).max(100).default("general"),
  versionRef: z.string().trim().max(200).optional().nullable(),
});

export const fileManageBodySchema = z.object({
  operation: z.enum(["list", "metadata", "download"]),
  driveFileId: z.string().min(1).optional(),
  clientFileId: z.string().uuid().optional(),
  folderKey: driveFolderKeySchema.optional(),
});
