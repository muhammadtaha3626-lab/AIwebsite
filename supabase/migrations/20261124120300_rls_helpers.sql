-- Authorisation helpers. Never trust auth.users.raw_user_meta_data for authz.

CREATE OR REPLACE FUNCTION public.current_profile_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role
  FROM public.profiles
  WHERE user_id = auth.uid()
    AND is_active = true
$$;

CREATE OR REPLACE FUNCTION public.is_agency_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE user_id = auth.uid()
      AND is_active = true
      AND role = 'agency_admin'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_agency_staff()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE user_id = auth.uid()
      AND is_active = true
      AND role IN ('agency_admin', 'agency_staff')
  );
$$;

CREATE OR REPLACE FUNCTION public.is_client_user()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE user_id = auth.uid()
      AND is_active = true
      AND role = 'client'
  );
$$;

-- True when the current user may access the given client.
-- agency_admin: all clients
-- agency_staff: explicit staff_client_access grant
-- client: client_memberships row
CREATE OR REPLACE FUNCTION public.user_can_access_client(target_client_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    public.is_agency_admin()
    OR EXISTS (
      SELECT 1
      FROM public.staff_client_access sca
      JOIN public.profiles p ON p.user_id = sca.user_id
      WHERE sca.client_id = target_client_id
        AND sca.user_id = auth.uid()
        AND p.role = 'agency_staff'
        AND p.is_active = true
    )
    OR EXISTS (
      SELECT 1
      FROM public.client_memberships cm
      JOIN public.profiles p ON p.user_id = cm.user_id
      WHERE cm.client_id = target_client_id
        AND cm.user_id = auth.uid()
        AND p.role = 'client'
        AND p.is_active = true
    );
$$;

CREATE OR REPLACE FUNCTION public.user_can_write_client(target_client_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    public.is_agency_admin()
    OR EXISTS (
      SELECT 1
      FROM public.staff_client_access sca
      JOIN public.profiles p ON p.user_id = sca.user_id
      WHERE sca.client_id = target_client_id
        AND sca.user_id = auth.uid()
        AND sca.can_write = true
        AND p.role = 'agency_staff'
        AND p.is_active = true
    )
    OR EXISTS (
      SELECT 1
      FROM public.client_memberships cm
      JOIN public.profiles p ON p.user_id = cm.user_id
      WHERE cm.client_id = target_client_id
        AND cm.user_id = auth.uid()
        AND p.role = 'client'
        AND p.is_active = true
    );
$$;

REVOKE ALL ON FUNCTION public.current_profile_role() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_agency_admin() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_agency_staff() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_client_user() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.user_can_access_client(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.user_can_write_client(UUID) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.current_profile_role() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_agency_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_agency_staff() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_client_user() TO authenticated;
GRANT EXECUTE ON FUNCTION public.user_can_access_client(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.user_can_write_client(UUID) TO authenticated;
