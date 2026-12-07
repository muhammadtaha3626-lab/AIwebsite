export type ClientRecord = {
  id: string;
  email: string;
  email_normalized: string;
  display_name: string | null;
  status: "active" | "archived" | "pending";
  provisioning_status:
    | "not_started"
    | "queued"
    | "provisioning"
    | "ready"
    | "failed"
    | "not_configured";
  google_drive_folder_id: string | null;
  created_at: string;
  updated_at: string;
  project_count?: number;
};

export type ClientListResponse = {
  items: ClientRecord[];
  total: number;
  page: number;
  pageSize: number;
};

export type ApiErrorBody = {
  error?: { code?: string; message?: string };
};
