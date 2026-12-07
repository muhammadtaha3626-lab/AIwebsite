-- Run AFTER auth users exist (scripts/seed-test-users.mjs or Admin API).
-- Apply in Supabase SQL Editor as postgres, then users can sign in with roles.

BEGIN;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.clients TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.profiles TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.client_memberships TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.staff_client_access TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.client_email_history TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.invitations TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.projects TO service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.audit_logs TO service_role;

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

INSERT INTO public.profiles (user_id, email, full_name, role, is_active)
SELECT u.id, u.email, v.full_name, v.role, true
FROM auth.users u
JOIN (
  VALUES
    ('admin@test.aiwp.local', 'Test Agency Admin', 'agency_admin'),
    ('staff@test.aiwp.local', 'Test Agency Staff', 'agency_staff'),
    ('staff-limited@test.aiwp.local', 'Test Limited Staff', 'agency_staff'),
    ('client-a@test.aiwp.local', 'Test Client A', 'client'),
    ('client-b@test.aiwp.local', 'Test Client B', 'client')
) AS v(email, full_name, role) ON lower(u.email) = v.email
ON CONFLICT (user_id) DO UPDATE
SET
  email = EXCLUDED.email,
  full_name = EXCLUDED.full_name,
  role = EXCLUDED.role,
  is_active = true,
  updated_at = now();

INSERT INTO public.client_memberships (client_id, user_id, membership_role)
SELECT 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', u.id, 'owner'
FROM auth.users u WHERE lower(u.email) = 'client-a@test.aiwp.local'
ON CONFLICT (client_id, user_id) DO UPDATE SET membership_role = 'owner';

INSERT INTO public.client_memberships (client_id, user_id, membership_role)
SELECT 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', u.id, 'owner'
FROM auth.users u WHERE lower(u.email) = 'client-b@test.aiwp.local'
ON CONFLICT (client_id, user_id) DO UPDATE SET membership_role = 'owner';

INSERT INTO public.staff_client_access (client_id, user_id, can_write)
SELECT c.client_id, u.id, true
FROM auth.users u
CROSS JOIN (
  VALUES
    ('staff@test.aiwp.local', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid),
    ('staff@test.aiwp.local', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'::uuid),
    ('staff-limited@test.aiwp.local', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid)
) AS c(email, client_id)
WHERE lower(u.email) = c.email
ON CONFLICT (client_id, user_id) DO UPDATE SET can_write = true;

COMMIT;
