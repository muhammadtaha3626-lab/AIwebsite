-- Row Level Security for every client-specific and sensitive table.

ALTER TABLE public.clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.client_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_client_access ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.client_email_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.meetings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transcripts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.client_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.requirement_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.brand_blueprints ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_provider_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_generation_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.websites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.website_pages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.website_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.version_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.revision_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workflow_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workflow_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.qa_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.backups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.integration_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- profiles
CREATE POLICY profiles_select_self_or_agency ON public.profiles
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_agency_staff());

CREATE POLICY profiles_update_self ON public.profiles
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (
    user_id = auth.uid()
    AND role = (SELECT role FROM public.profiles WHERE user_id = auth.uid())
  );

CREATE POLICY profiles_admin_all ON public.profiles
  FOR ALL TO authenticated
  USING (public.is_agency_admin())
  WITH CHECK (public.is_agency_admin());

-- clients
CREATE POLICY clients_select_access ON public.clients
  FOR SELECT TO authenticated
  USING (public.user_can_access_client(id));

CREATE POLICY clients_write_agency ON public.clients
  FOR ALL TO authenticated
  USING (public.is_agency_admin() OR public.user_can_write_client(id))
  WITH CHECK (public.is_agency_admin() OR public.user_can_write_client(id));

-- memberships / staff grants
CREATE POLICY client_memberships_select ON public.client_memberships
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_agency_staff());

CREATE POLICY client_memberships_admin ON public.client_memberships
  FOR ALL TO authenticated
  USING (public.is_agency_admin())
  WITH CHECK (public.is_agency_admin());

CREATE POLICY staff_client_access_select ON public.staff_client_access
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_agency_admin());

CREATE POLICY staff_client_access_admin ON public.staff_client_access
  FOR ALL TO authenticated
  USING (public.is_agency_admin())
  WITH CHECK (public.is_agency_admin());

CREATE POLICY client_email_history_select ON public.client_email_history
  FOR SELECT TO authenticated
  USING (public.user_can_access_client(client_id));

CREATE POLICY client_email_history_insert_agency ON public.client_email_history
  FOR INSERT TO authenticated
  WITH CHECK (public.is_agency_staff() AND public.user_can_write_client(client_id));

-- invitations: agency only
CREATE POLICY invitations_agency ON public.invitations
  FOR ALL TO authenticated
  USING (public.is_agency_staff())
  WITH CHECK (public.is_agency_admin() OR public.is_agency_staff());

-- Generic client-scoped pattern applied to domain tables
CREATE POLICY projects_select ON public.projects FOR SELECT TO authenticated
  USING (public.user_can_access_client(client_id));
CREATE POLICY projects_write ON public.projects FOR ALL TO authenticated
  USING (public.user_can_write_client(client_id))
  WITH CHECK (public.user_can_write_client(client_id));

CREATE POLICY meetings_select ON public.meetings FOR SELECT TO authenticated
  USING (public.user_can_access_client(client_id));
CREATE POLICY meetings_write ON public.meetings FOR ALL TO authenticated
  USING (public.user_can_write_client(client_id))
  WITH CHECK (public.user_can_write_client(client_id));

CREATE POLICY transcripts_select ON public.transcripts FOR SELECT TO authenticated
  USING (client_id IS NOT NULL AND public.user_can_access_client(client_id));
CREATE POLICY transcripts_write ON public.transcripts FOR ALL TO authenticated
  USING (client_id IS NOT NULL AND public.user_can_write_client(client_id))
  WITH CHECK (client_id IS NOT NULL AND public.user_can_write_client(client_id));
CREATE POLICY transcripts_agency_review ON public.transcripts FOR SELECT TO authenticated
  USING (public.is_agency_staff());

CREATE POLICY client_files_select ON public.client_files FOR SELECT TO authenticated
  USING (public.user_can_access_client(client_id));
CREATE POLICY client_files_write ON public.client_files FOR ALL TO authenticated
  USING (public.user_can_write_client(client_id))
  WITH CHECK (public.user_can_write_client(client_id));

CREATE POLICY requirement_versions_select ON public.requirement_versions FOR SELECT TO authenticated
  USING (public.user_can_access_client(client_id));
CREATE POLICY requirement_versions_write ON public.requirement_versions FOR ALL TO authenticated
  USING (public.user_can_write_client(client_id))
  WITH CHECK (public.user_can_write_client(client_id));

CREATE POLICY brand_blueprints_select ON public.brand_blueprints FOR SELECT TO authenticated
  USING (public.user_can_access_client(client_id));
CREATE POLICY brand_blueprints_write ON public.brand_blueprints FOR ALL TO authenticated
  USING (public.user_can_write_client(client_id))
  WITH CHECK (public.user_can_write_client(client_id));

-- AI provider settings: agency only (no secrets stored)
CREATE POLICY ai_provider_settings_agency ON public.ai_provider_settings
  FOR ALL TO authenticated
  USING (public.is_agency_staff())
  WITH CHECK (public.is_agency_admin());

CREATE POLICY ai_generation_jobs_select ON public.ai_generation_jobs FOR SELECT TO authenticated
  USING (public.user_can_access_client(client_id) AND public.is_agency_staff());
CREATE POLICY ai_generation_jobs_write ON public.ai_generation_jobs FOR ALL TO authenticated
  USING (public.is_agency_staff() AND public.user_can_write_client(client_id))
  WITH CHECK (public.is_agency_staff() AND public.user_can_write_client(client_id));

CREATE POLICY websites_select ON public.websites FOR SELECT TO authenticated
  USING (public.user_can_access_client(client_id));
CREATE POLICY websites_write ON public.websites FOR ALL TO authenticated
  USING (public.user_can_write_client(client_id))
  WITH CHECK (public.user_can_write_client(client_id));

CREATE POLICY website_pages_select ON public.website_pages FOR SELECT TO authenticated
  USING (public.user_can_access_client(client_id));
CREATE POLICY website_pages_write ON public.website_pages FOR ALL TO authenticated
  USING (public.user_can_write_client(client_id))
  WITH CHECK (public.user_can_write_client(client_id));

CREATE POLICY website_versions_select ON public.website_versions FOR SELECT TO authenticated
  USING (public.user_can_access_client(client_id));
CREATE POLICY website_versions_write ON public.website_versions FOR ALL TO authenticated
  USING (public.user_can_write_client(client_id))
  WITH CHECK (public.user_can_write_client(client_id));

CREATE POLICY version_assets_select ON public.version_assets FOR SELECT TO authenticated
  USING (public.user_can_access_client(client_id));
CREATE POLICY version_assets_write ON public.version_assets FOR ALL TO authenticated
  USING (public.user_can_write_client(client_id))
  WITH CHECK (public.user_can_write_client(client_id));

CREATE POLICY revision_requests_select ON public.revision_requests FOR SELECT TO authenticated
  USING (public.user_can_access_client(client_id));
CREATE POLICY revision_requests_write ON public.revision_requests FOR ALL TO authenticated
  USING (public.user_can_write_client(client_id))
  WITH CHECK (public.user_can_write_client(client_id));

CREATE POLICY feedback_select ON public.feedback FOR SELECT TO authenticated
  USING (public.user_can_access_client(client_id));
CREATE POLICY feedback_write ON public.feedback FOR ALL TO authenticated
  USING (public.user_can_write_client(client_id))
  WITH CHECK (public.user_can_write_client(client_id));

CREATE POLICY approvals_select ON public.approvals FOR SELECT TO authenticated
  USING (public.user_can_access_client(client_id));
CREATE POLICY approvals_write ON public.approvals FOR ALL TO authenticated
  USING (public.user_can_write_client(client_id))
  WITH CHECK (public.user_can_write_client(client_id));

CREATE POLICY qa_reports_select ON public.qa_reports FOR SELECT TO authenticated
  USING (public.user_can_access_client(client_id));
CREATE POLICY qa_reports_write ON public.qa_reports FOR ALL TO authenticated
  USING (public.is_agency_staff() AND public.user_can_write_client(client_id))
  WITH CHECK (public.is_agency_staff() AND public.user_can_write_client(client_id));

CREATE POLICY backups_select ON public.backups FOR SELECT TO authenticated
  USING (
    public.is_agency_staff()
    AND (client_id IS NULL OR public.user_can_access_client(client_id))
  );
CREATE POLICY backups_write ON public.backups FOR ALL TO authenticated
  USING (public.is_agency_admin())
  WITH CHECK (public.is_agency_admin());

-- Workflow logs: agency only — clients must never read these
CREATE POLICY workflow_runs_agency ON public.workflow_runs
  FOR ALL TO authenticated
  USING (public.is_agency_staff())
  WITH CHECK (public.is_agency_staff());

CREATE POLICY workflow_events_agency ON public.workflow_events
  FOR ALL TO authenticated
  USING (public.is_agency_staff())
  WITH CHECK (public.is_agency_staff());

-- Integration settings: agency admin only (clients blocked)
CREATE POLICY integration_settings_admin ON public.integration_settings
  FOR ALL TO authenticated
  USING (public.is_agency_admin())
  WITH CHECK (public.is_agency_admin());

CREATE POLICY integration_settings_staff_read ON public.integration_settings
  FOR SELECT TO authenticated
  USING (public.is_agency_staff());

-- Audit logs: agency staff read; insert via service role / admin
CREATE POLICY audit_logs_agency_select ON public.audit_logs
  FOR SELECT TO authenticated
  USING (public.is_agency_staff());

CREATE POLICY audit_logs_insert_authenticated ON public.audit_logs
  FOR INSERT TO authenticated
  WITH CHECK (actor_user_id = auth.uid() OR public.is_agency_staff());
