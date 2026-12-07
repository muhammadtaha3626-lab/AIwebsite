/** Stable folder keys — identity is Drive file ID + appProperties, never display name. */
export const DRIVE_FOLDER_KEYS = [
  "client_profile",
  "meeting_transcripts",
  "requirements",
  "brand_assets",
  "website_projects",
  "website_versions",
  "feedback",
  "approvals",
  "backups",
] as const;

export type DriveFolderKey = (typeof DRIVE_FOLDER_KEYS)[number];

export const DRIVE_APP_PROPERTY_CLIENT_ID = "aiwp_client_id";
export const DRIVE_APP_PROPERTY_FOLDER_KEY = "aiwp_folder_key";
export const DRIVE_APP_PROPERTY_PROJECT_ID = "aiwp_project_id";

export function driveProvisionIdempotencyKey(clientId: string): string {
  return `drive-provision:${clientId}`;
}

export function driveReconcileIdempotencyKey(clientId: string): string {
  return `drive-reconcile:${clientId}`;
}

export function driveUploadIdempotencyKey(
  clientId: string,
  fileRecordId: string,
): string {
  return `drive-upload:${clientId}:${fileRecordId}`;
}

export function driveManageIdempotencyKey(
  clientId: string,
  operation: string,
  resourceId: string,
): string {
  return `drive-manage:${operation}:${clientId}:${resourceId}`;
}
