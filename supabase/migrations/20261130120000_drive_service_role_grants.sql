-- Drive tables need explicit service_role GRANTs for provision locks and
-- signed n8n callbacks (RLS is bypassed, but table privileges are not).

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.client_drive_folders TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.drive_provision_locks TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.drive_download_grants TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.client_files TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.client_drive_folders TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.drive_provision_locks TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.drive_download_grants TO authenticated;
