export const BACKUP_TYPES = [
  "website_json",
  "elementor_snapshot",
  "wordpress_database",
  "wordpress_files",
  "media_assets",
  "supabase_database",
  "pre_publish",
  "full_site",
  "manifest_only",
] as const;

export type BackupType = (typeof BACKUP_TYPES)[number];

export const STORAGE_TARGETS = [
  "drive_backups",
  "s3_independent",
  "supabase_native",
  "mixed",
] as const;

export type StorageTarget = (typeof STORAGE_TARGETS)[number];

export type BackupManifest = {
  schemaVersion: "1.0.0";
  backupType: BackupType;
  items: Array<{
    path: string;
    sizeBytes?: number;
    checksumSha256?: string;
    kind: string;
  }>;
  generatedAt: string;
  notes?: string[];
};
