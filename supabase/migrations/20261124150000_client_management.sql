-- Phase 6: client management — provisioning states + agency insert RLS

ALTER TABLE public.clients
  ADD COLUMN IF NOT EXISTS provisioning_status TEXT NOT NULL DEFAULT 'not_started'
    CHECK (
      provisioning_status IN (
        'not_started',
        'queued',
        'provisioning',
        'ready',
        'failed',
        'not_configured'
      )
    );

CREATE INDEX IF NOT EXISTS idx_clients_provisioning_status
  ON public.clients (provisioning_status);

CREATE INDEX IF NOT EXISTS idx_clients_email_normalized_lookup
  ON public.clients (email_normalized);

CREATE INDEX IF NOT EXISTS idx_projects_client_id ON public.projects (client_id);

-- Replace FOR ALL write policy so agency staff can INSERT new clients
-- (user_can_write_client cannot succeed for a brand-new id).
DROP POLICY IF EXISTS clients_write_agency ON public.clients;

CREATE POLICY clients_insert_agency ON public.clients
  FOR INSERT TO authenticated
  WITH CHECK (public.is_agency_staff());

CREATE POLICY clients_update_agency ON public.clients
  FOR UPDATE TO authenticated
  USING (public.is_agency_admin() OR public.user_can_write_client(id))
  WITH CHECK (public.is_agency_admin() OR public.user_can_write_client(id));

CREATE POLICY clients_delete_agency ON public.clients
  FOR DELETE TO authenticated
  USING (public.is_agency_admin());
