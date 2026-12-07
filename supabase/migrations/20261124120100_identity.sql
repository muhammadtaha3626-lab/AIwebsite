-- Phase 4: identity, memberships, invitations
-- Roles: agency_admin (agency administrator), agency_staff, client

CREATE TABLE public.clients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email CITEXT NOT NULL,
  email_normalized TEXT GENERATED ALWAYS AS (lower(btrim(email::text))) STORED,
  email_verified_at TIMESTAMPTZ,
  display_name TEXT,
  google_drive_folder_id TEXT UNIQUE,
  google_drive_reconciled_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'archived', 'pending')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT clients_email_normalized_unique UNIQUE (email_normalized)
);

CREATE TABLE public.profiles (
  user_id UUID PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  email CITEXT NOT NULL,
  full_name TEXT,
  role TEXT NOT NULL
    CHECK (role IN ('agency_admin', 'agency_staff', 'client')),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Client users belong to exactly one client via memberships.
-- Agency staff may receive explicit per-client grants.
CREATE TABLE public.client_memberships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NOT NULL REFERENCES public.clients (id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles (user_id) ON DELETE CASCADE,
  membership_role TEXT NOT NULL DEFAULT 'member'
    CHECK (membership_role IN ('member', 'owner')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (client_id, user_id)
);

CREATE TABLE public.staff_client_access (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NOT NULL REFERENCES public.clients (id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles (user_id) ON DELETE CASCADE,
  can_write BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by UUID REFERENCES public.profiles (user_id),
  UNIQUE (client_id, user_id)
);

CREATE TABLE public.client_email_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NOT NULL REFERENCES public.clients (id) ON DELETE CASCADE,
  old_email CITEXT NOT NULL,
  new_email CITEXT NOT NULL,
  changed_by UUID REFERENCES public.profiles (user_id),
  changed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email CITEXT NOT NULL,
  email_normalized TEXT GENERATED ALWAYS AS (lower(btrim(email::text))) STORED,
  role TEXT NOT NULL
    CHECK (role IN ('agency_admin', 'agency_staff', 'client')),
  client_id UUID REFERENCES public.clients (id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  invited_by UUID REFERENCES public.profiles (user_id),
  expires_at TIMESTAMPTZ NOT NULL,
  accepted_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT invitations_client_required_for_client_role
    CHECK (role <> 'client' OR client_id IS NOT NULL)
);

CREATE INDEX idx_clients_status ON public.clients (status);
CREATE INDEX idx_profiles_role ON public.profiles (role);
CREATE INDEX idx_client_memberships_user ON public.client_memberships (user_id);
CREATE INDEX idx_client_memberships_client ON public.client_memberships (client_id);
CREATE INDEX idx_staff_client_access_user ON public.staff_client_access (user_id);
CREATE INDEX idx_staff_client_access_client ON public.staff_client_access (client_id);
CREATE INDEX idx_client_email_history_client ON public.client_email_history (client_id);
CREATE INDEX idx_invitations_email_normalized ON public.invitations (email_normalized);

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_clients_updated_at
  BEFORE UPDATE ON public.clients
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Email changes never alter client UUID; history is append-only.
CREATE OR REPLACE FUNCTION public.log_client_email_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.email IS DISTINCT FROM OLD.email THEN
    INSERT INTO public.client_email_history (client_id, old_email, new_email, changed_by)
    VALUES (OLD.id, OLD.email, NEW.email, auth.uid());
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_clients_email_history
  AFTER UPDATE OF email ON public.clients
  FOR EACH ROW EXECUTE FUNCTION public.log_client_email_change();
