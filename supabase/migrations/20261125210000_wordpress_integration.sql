-- Phase 11: WordPress / Elementor production integration

ALTER TABLE public.websites
  ADD COLUMN IF NOT EXISTS wp_site_key TEXT,
  ADD COLUMN IF NOT EXISTS wp_base_url TEXT,
  ADD COLUMN IF NOT EXISTS wp_connection_status TEXT NOT NULL DEFAULT 'not_configured'
    CHECK (
      wp_connection_status IN (
        'not_configured',
        'configured',
        'error',
        'degraded'
      )
    ),
  ADD COLUMN IF NOT EXISTS wp_environment TEXT NOT NULL DEFAULT 'staging'
    CHECK (wp_environment IN ('staging', 'draft', 'production')),
  ADD COLUMN IF NOT EXISTS wp_compatibility JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS wp_last_health_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS wp_live_native_edit_verified BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS last_apply_error JSONB,
  ADD COLUMN IF NOT EXISTS last_apply_warnings JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS active_version_id UUID REFERENCES public.website_versions (id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS public.wordpress_page_maps (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NOT NULL REFERENCES public.clients (id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES public.projects (id) ON DELETE CASCADE,
  website_id UUID NOT NULL REFERENCES public.websites (id) ON DELETE CASCADE,
  platform_page_id TEXT NOT NULL,
  wp_post_id BIGINT NOT NULL,
  elementor_edit_url TEXT,
  preview_url TEXT,
  content_hash TEXT,
  status TEXT NOT NULL DEFAULT 'draft',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (website_id, platform_page_id)
);

CREATE INDEX IF NOT EXISTS idx_wordpress_page_maps_client
  ON public.wordpress_page_maps (client_id);

CREATE TABLE IF NOT EXISTS public.wordpress_apply_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NOT NULL REFERENCES public.clients (id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES public.projects (id) ON DELETE CASCADE,
  website_id UUID NOT NULL REFERENCES public.websites (id) ON DELETE CASCADE,
  website_version_id UUID REFERENCES public.website_versions (id) ON DELETE SET NULL,
  job_type TEXT NOT NULL
    CHECK (
      job_type IN (
        'website_generate',
        'page_update',
        'asset_sync',
        'preview'
      )
    ),
  status TEXT NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'running', 'succeeded', 'failed', 'cancelled')),
  workflow_run_id UUID REFERENCES public.workflow_runs (id) ON DELETE SET NULL,
  result JSONB,
  error JSONB,
  warnings JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_by UUID REFERENCES public.profiles (user_id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_wordpress_apply_jobs_website
  ON public.wordpress_apply_jobs (website_id, created_at DESC);

ALTER TABLE public.wordpress_page_maps ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wordpress_apply_jobs ENABLE ROW LEVEL SECURITY;

CREATE POLICY wordpress_page_maps_select ON public.wordpress_page_maps
  FOR SELECT TO authenticated
  USING (public.user_can_access_client(client_id));

CREATE POLICY wordpress_page_maps_write ON public.wordpress_page_maps
  FOR ALL TO authenticated
  USING (public.user_can_write_client(client_id))
  WITH CHECK (public.user_can_write_client(client_id));

CREATE POLICY wordpress_apply_jobs_select ON public.wordpress_apply_jobs
  FOR SELECT TO authenticated
  USING (public.user_can_access_client(client_id));

CREATE POLICY wordpress_apply_jobs_write ON public.wordpress_apply_jobs
  FOR ALL TO authenticated
  USING (public.user_can_write_client(client_id))
  WITH CHECK (public.user_can_write_client(client_id));

DROP TRIGGER IF EXISTS trg_wordpress_page_maps_updated_at ON public.wordpress_page_maps;
CREATE TRIGGER trg_wordpress_page_maps_updated_at
  BEFORE UPDATE ON public.wordpress_page_maps
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.wordpress_page_maps TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.wordpress_apply_jobs TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.websites TO service_role;
