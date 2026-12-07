-- Service-role needs table privileges for server-side seeding, invitations, and webhooks.
-- RLS is bypassed by service_role; GRANT is still required on locked-down schemas.

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.clients TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.profiles TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.client_memberships TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.staff_client_access TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.client_email_history TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.invitations TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.projects TO service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.audit_logs TO service_role;
