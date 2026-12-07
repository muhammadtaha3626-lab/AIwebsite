-- Client self-signup requests: pending until agency admin/staff approve.
-- Auth user may exist without an active profile until approval.

CREATE TABLE IF NOT EXISTS public.signup_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email CITEXT NOT NULL,
  email_normalized TEXT GENERATED ALWAYS AS (lower(btrim(email::text))) STORED,
  full_name TEXT,
  auth_user_id UUID REFERENCES auth.users (id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewed_by UUID REFERENCES public.profiles (user_id),
  reviewed_at TIMESTAMPTZ,
  rejection_reason TEXT,
  client_id UUID REFERENCES public.clients (id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_signup_requests_pending_email
  ON public.signup_requests (email_normalized)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_signup_requests_status_created
  ON public.signup_requests (status, created_at DESC);

CREATE TRIGGER trg_signup_requests_updated_at
  BEFORE UPDATE ON public.signup_requests
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.agency_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles (user_id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'signup_request'
    CHECK (kind IN ('signup_request', 'general')),
  related_signup_request_id UUID REFERENCES public.signup_requests (id) ON DELETE SET NULL,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_agency_notifications_user
  ON public.agency_notifications (user_id, created_at DESC);

ALTER TABLE public.signup_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agency_notifications ENABLE ROW LEVEL SECURITY;

-- Agency staff/admin can read signup requests; writes go through service role / Route Handlers.
CREATE POLICY signup_requests_agency_select ON public.signup_requests
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = auth.uid()
        AND p.is_active = true
        AND p.role IN ('agency_admin', 'agency_staff')
    )
  );

CREATE POLICY agency_notifications_select ON public.agency_notifications
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY agency_notifications_update ON public.agency_notifications
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

GRANT SELECT ON TABLE public.signup_requests TO authenticated;
GRANT SELECT, UPDATE ON TABLE public.agency_notifications TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.signup_requests TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.agency_notifications TO service_role;
