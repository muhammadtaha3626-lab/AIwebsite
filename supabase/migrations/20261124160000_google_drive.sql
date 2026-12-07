-- Phase 7: Google Drive folder map, locks, file metadata extensions, download grants

CREATE TABLE public.client_drive_folders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NOT NULL UNIQUE REFERENCES public.clients (id) ON DELETE CASCADE,
  parent_folder_id TEXT UNIQUE,
  -- Subfolder IDs keyed by stable folder_key (never use names as identity)
  folders JSONB NOT NULL DEFAULT '{}'::jsonb,
  shared_drive_id TEXT,
  drive_kind TEXT NOT NULL DEFAULT 'shared_drive'
    CHECK (drive_kind IN ('shared_drive', 'my_drive')),
  provision_status TEXT NOT NULL DEFAULT 'not_configured'
    CHECK (
      provision_status IN (
        'not_configured',
        'queued',
        'provisioning',
        'ready',
        'failed',
        'needs_reconciliation'
      )
    ),
  lock_owner TEXT,
  lock_expires_at TIMESTAMPTZ,
  last_error JSONB,
  last_reconciled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_client_drive_folders_status
  ON public.client_drive_folders (provision_status);

CREATE INDEX idx_client_drive_folders_parent
  ON public.client_drive_folders (parent_folder_id)
  WHERE parent_folder_id IS NOT NULL;

-- Short-lived advisory lock rows for concurrent ensure (also mirrored in app logic)
CREATE TABLE public.drive_provision_locks (
  client_id UUID PRIMARY KEY REFERENCES public.clients (id) ON DELETE CASCADE,
  lock_owner TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  acquired_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX idx_drive_provision_locks_expires
  ON public.drive_provision_locks (expires_at);

ALTER TABLE public.client_files
  ADD COLUMN IF NOT EXISTS folder_key TEXT,
  ADD COLUMN IF NOT EXISTS project_folder_id TEXT,
  ADD COLUMN IF NOT EXISTS version_ref TEXT,
  ADD COLUMN IF NOT EXISTS drive_web_view_link TEXT,
  ADD COLUMN IF NOT EXISTS upload_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (
      upload_status IN (
        'pending',
        'uploading',
        'ready',
        'failed',
        'not_configured'
      )
    ),
  ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE INDEX IF NOT EXISTS idx_client_files_drive_file
  ON public.client_files (drive_file_id)
  WHERE drive_file_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_client_files_folder_key
  ON public.client_files (client_id, folder_key);

-- Authorised download grants (hashed token); never public Drive links
CREATE TABLE public.drive_download_grants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NOT NULL REFERENCES public.clients (id) ON DELETE CASCADE,
  client_file_id UUID NOT NULL REFERENCES public.client_files (id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  created_by UUID REFERENCES public.profiles (user_id),
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_drive_download_grants_file
  ON public.drive_download_grants (client_file_id);

CREATE INDEX idx_drive_download_grants_expires
  ON public.drive_download_grants (expires_at);

CREATE TRIGGER trg_client_drive_folders_updated_at
  BEFORE UPDATE ON public.client_drive_folders
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.client_drive_folders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.drive_provision_locks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.drive_download_grants ENABLE ROW LEVEL SECURITY;

CREATE POLICY client_drive_folders_select ON public.client_drive_folders
  FOR SELECT TO authenticated
  USING (public.user_can_access_client(client_id));

CREATE POLICY client_drive_folders_write ON public.client_drive_folders
  FOR ALL TO authenticated
  USING (public.is_agency_admin() OR public.user_can_write_client(client_id))
  WITH CHECK (public.is_agency_admin() OR public.user_can_write_client(client_id));

-- Locks: agency staff only (service role used by webhook handlers)
CREATE POLICY drive_provision_locks_agency ON public.drive_provision_locks
  FOR ALL TO authenticated
  USING (public.is_agency_staff())
  WITH CHECK (public.is_agency_staff());

CREATE POLICY drive_download_grants_select ON public.drive_download_grants
  FOR SELECT TO authenticated
  USING (public.user_can_access_client(client_id));

CREATE POLICY drive_download_grants_write ON public.drive_download_grants
  FOR ALL TO authenticated
  USING (public.user_can_write_client(client_id) OR public.is_agency_admin())
  WITH CHECK (public.user_can_write_client(client_id) OR public.is_agency_admin());

-- Keep clients.google_drive_folder_id in sync via trigger when parent is set
CREATE OR REPLACE FUNCTION public.sync_client_drive_parent()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.parent_folder_id IS NOT NULL THEN
    UPDATE public.clients
    SET
      google_drive_folder_id = NEW.parent_folder_id,
      google_drive_reconciled_at = COALESCE(NEW.last_reconciled_at, now())
    WHERE id = NEW.client_id
      AND (
        google_drive_folder_id IS DISTINCT FROM NEW.parent_folder_id
        OR google_drive_reconciled_at IS NULL
      );
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_sync_client_drive_parent
  AFTER INSERT OR UPDATE OF parent_folder_id, last_reconciled_at
  ON public.client_drive_folders
  FOR EACH ROW EXECUTE FUNCTION public.sync_client_drive_parent();
