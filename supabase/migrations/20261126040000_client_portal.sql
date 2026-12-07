-- Phase 14: Client portal — submissions, approvals with reject, secure previews, notifications

ALTER TABLE public.clients
  ADD COLUMN IF NOT EXISTS client_can_publish BOOLEAN NOT NULL DEFAULT false;

COMMENT ON COLUMN public.clients.client_can_publish IS
  'Agency policy flag. Clients never get final publish unless explicitly authorised.';

-- Approvals: support rejection + comments; bind exact version + hash
ALTER TABLE public.approvals
  ADD COLUMN IF NOT EXISTS comment TEXT,
  ADD COLUMN IF NOT EXISTS decision TEXT;

-- Expand status check to include rejected (drop + recreate)
ALTER TABLE public.approvals DROP CONSTRAINT IF EXISTS approvals_status_check;
ALTER TABLE public.approvals
  ADD CONSTRAINT approvals_status_check
  CHECK (status IN ('approved', 'rejected', 'revoked', 'invalidated'));

ALTER TABLE public.approvals DROP CONSTRAINT IF EXISTS approvals_scope_check;
ALTER TABLE public.approvals
  ADD CONSTRAINT approvals_scope_check
  CHECK (scope IN ('client_content', 'agency_publish', 'client_version'));

COMMENT ON TABLE public.approvals IS
  'Approvals bind exact website_version_id + content_hash. Client scope is not final publish.';

-- Feedback must associate to a website version for portal submissions
ALTER TABLE public.feedback
  ADD COLUMN IF NOT EXISTS project_id UUID REFERENCES public.projects (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS subject TEXT,
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'acknowledged', 'resolved', 'dismissed'));

-- Text / structured client submissions (testimonials, content blocks, references)
CREATE TABLE IF NOT EXISTS public.portal_submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NOT NULL REFERENCES public.clients (id) ON DELETE CASCADE,
  project_id UUID REFERENCES public.projects (id) ON DELETE SET NULL,
  website_id UUID REFERENCES public.websites (id) ON DELETE SET NULL,
  submitted_by UUID REFERENCES public.profiles (user_id),
  kind TEXT NOT NULL
    CHECK (
      kind IN (
        'testimonial',
        'website_content',
        'reference_website',
        'brand_note'
      )
    ),
  title TEXT,
  body TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  client_file_id UUID REFERENCES public.client_files (id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'submitted'
    CHECK (status IN ('submitted', 'reviewed', 'accepted', 'rejected')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_portal_submissions_client
  ON public.portal_submissions (client_id, created_at DESC);

-- Secure staging preview access (no public confidential previews)
CREATE TABLE IF NOT EXISTS public.staging_preview_grants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NOT NULL REFERENCES public.clients (id) ON DELETE CASCADE,
  project_id UUID REFERENCES public.projects (id) ON DELETE SET NULL,
  website_id UUID NOT NULL REFERENCES public.websites (id) ON DELETE CASCADE,
  website_version_id UUID REFERENCES public.website_versions (id) ON DELETE SET NULL,
  token_hash TEXT NOT NULL UNIQUE,
  preview_url TEXT,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_by UUID REFERENCES public.profiles (user_id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_staging_preview_grants_client
  ON public.staging_preview_grants (client_id, expires_at DESC);

-- Client-facing notifications (no workflow logs / credentials)
CREATE TABLE IF NOT EXISTS public.portal_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NOT NULL REFERENCES public.clients (id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.profiles (user_id) ON DELETE CASCADE,
  kind TEXT NOT NULL
    CHECK (
      kind IN (
        'preview_ready',
        'approval_requested',
        'approval_decision',
        'feedback_received',
        'revision_update',
        'asset_received',
        'general'
      )
    ),
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  link_path TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_portal_notifications_user
  ON public.portal_notifications (user_id, created_at DESC)
  WHERE read_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_portal_notifications_client
  ON public.portal_notifications (client_id, created_at DESC);

-- client_files purpose guidance for portal brand assets
COMMENT ON COLUMN public.client_files.purpose IS
  'Portal purposes include logo, image, video, brand_guidelines, testimonial_asset, website_content.';

ALTER TABLE public.portal_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staging_preview_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.portal_notifications ENABLE ROW LEVEL SECURITY;

CREATE POLICY portal_submissions_select ON public.portal_submissions
  FOR SELECT TO authenticated
  USING (public.user_can_access_client(client_id));

CREATE POLICY portal_submissions_write ON public.portal_submissions
  FOR ALL TO authenticated
  USING (public.user_can_write_client(client_id))
  WITH CHECK (public.user_can_write_client(client_id));

CREATE POLICY staging_preview_grants_select ON public.staging_preview_grants
  FOR SELECT TO authenticated
  USING (public.user_can_access_client(client_id));

CREATE POLICY staging_preview_grants_write ON public.staging_preview_grants
  FOR ALL TO authenticated
  USING (public.user_can_write_client(client_id))
  WITH CHECK (public.user_can_write_client(client_id));

CREATE POLICY portal_notifications_select ON public.portal_notifications
  FOR SELECT TO authenticated
  USING (
    public.user_can_access_client(client_id)
    AND (user_id IS NULL OR user_id = auth.uid() OR public.is_agency_staff() OR public.is_agency_admin())
  );

CREATE POLICY portal_notifications_write ON public.portal_notifications
  FOR ALL TO authenticated
  USING (public.user_can_write_client(client_id))
  WITH CHECK (public.user_can_write_client(client_id));

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.portal_submissions TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.staging_preview_grants TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.portal_notifications TO service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.approvals TO service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.feedback TO service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.revision_requests TO service_role;
GRANT SELECT, UPDATE ON TABLE public.clients TO service_role;
