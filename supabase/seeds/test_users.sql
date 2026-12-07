-- Disposable test users for local/staging.
-- Run in Supabase SQL Editor (postgres role), then sign in at /login.
-- Shared password: TestPassword123!

BEGIN;

-- Privileges required by scripts/seed-test-users.mjs and server service-role paths.
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.clients TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.profiles TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.client_memberships TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.staff_client_access TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.client_email_history TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.invitations TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.projects TO service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.audit_logs TO service_role;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Fixed client UUIDs (idempotent re-runs).
INSERT INTO public.clients (id, email, display_name, status)
VALUES
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'client-a-org@test.aiwp.local', 'Test Client A Org', 'active'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'client-b-org@test.aiwp.local', 'Test Client B Org', 'active')
ON CONFLICT (id) DO UPDATE
SET
  email = EXCLUDED.email,
  display_name = EXCLUDED.display_name,
  status = EXCLUDED.status,
  updated_at = now();

-- Helper: upsert auth user + identity with known password.
CREATE OR REPLACE FUNCTION public._seed_test_auth_user(
  p_id UUID,
  p_email TEXT,
  p_password TEXT
) RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  v_encrypted TEXT := crypt(p_password, gen_salt('bf'));
BEGIN
  INSERT INTO auth.users (
    instance_id,
    id,
    aud,
    role,
    email,
    encrypted_password,
    email_confirmed_at,
    raw_app_meta_data,
    raw_user_meta_data,
    created_at,
    updated_at,
    confirmation_token,
    email_change,
    email_change_token_new,
    recovery_token
  )
  VALUES (
    '00000000-0000-0000-0000-000000000000',
    p_id,
    'authenticated',
    'authenticated',
    lower(p_email),
    v_encrypted,
    now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{}'::jsonb,
    now(),
    now(),
    '',
    '',
    '',
    ''
  )
  ON CONFLICT (id) DO UPDATE
  SET
    email = EXCLUDED.email,
    encrypted_password = EXCLUDED.encrypted_password,
    email_confirmed_at = COALESCE(auth.users.email_confirmed_at, now()),
    updated_at = now();

  INSERT INTO auth.identities (
    id,
    user_id,
    identity_data,
    provider,
    provider_id,
    last_sign_in_at,
    created_at,
    updated_at
  )
  VALUES (
    p_id,
    p_id,
    jsonb_build_object('sub', p_id::text, 'email', lower(p_email)),
    'email',
    p_id::text,
    now(),
    now(),
    now()
  )
  ON CONFLICT (provider, provider_id) DO UPDATE
  SET
    identity_data = EXCLUDED.identity_data,
    updated_at = now();

  RETURN p_id;
END;
$$;

DO $$
DECLARE
  pwd TEXT := 'TestPassword123!';
  admin_id UUID := '11111111-1111-4111-8111-111111111111';
  staff_id UUID := '22222222-2222-4222-8222-222222222222';
  staff_lim_id UUID := '33333333-3333-4333-8333-333333333333';
  client_a_id UUID := '44444444-4444-4444-8444-444444444444';
  client_b_id UUID := '55555555-5555-4555-8555-555555555555';
BEGIN
  PERFORM public._seed_test_auth_user(admin_id, 'admin@test.aiwp.local', pwd);
  PERFORM public._seed_test_auth_user(staff_id, 'staff@test.aiwp.local', pwd);
  PERFORM public._seed_test_auth_user(staff_lim_id, 'staff-limited@test.aiwp.local', pwd);
  PERFORM public._seed_test_auth_user(client_a_id, 'client-a@test.aiwp.local', pwd);
  PERFORM public._seed_test_auth_user(client_b_id, 'client-b@test.aiwp.local', pwd);

  INSERT INTO public.profiles (user_id, email, full_name, role, is_active)
  VALUES
    (admin_id, 'admin@test.aiwp.local', 'Test Agency Admin', 'agency_admin', true),
    (staff_id, 'staff@test.aiwp.local', 'Test Agency Staff', 'agency_staff', true),
    (staff_lim_id, 'staff-limited@test.aiwp.local', 'Test Limited Staff', 'agency_staff', true),
    (client_a_id, 'client-a@test.aiwp.local', 'Test Client A', 'client', true),
    (client_b_id, 'client-b@test.aiwp.local', 'Test Client B', 'client', true)
  ON CONFLICT (user_id) DO UPDATE
  SET
    email = EXCLUDED.email,
    full_name = EXCLUDED.full_name,
    role = EXCLUDED.role,
    is_active = true,
    updated_at = now();

  INSERT INTO public.client_memberships (client_id, user_id, membership_role)
  VALUES
    ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', client_a_id, 'owner'),
    ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', client_b_id, 'owner')
  ON CONFLICT (client_id, user_id) DO UPDATE
  SET membership_role = EXCLUDED.membership_role;

  INSERT INTO public.staff_client_access (client_id, user_id, can_write)
  VALUES
    ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', staff_id, true),
    ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', staff_id, true),
    ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', staff_lim_id, true)
  ON CONFLICT (client_id, user_id) DO UPDATE
  SET can_write = true;
END;
$$;

DROP FUNCTION public._seed_test_auth_user(UUID, TEXT, TEXT);

COMMIT;
