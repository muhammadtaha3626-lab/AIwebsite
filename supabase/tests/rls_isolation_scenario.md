# RLS isolation scenario (Client A vs Client B)

Run after migrations on a disposable Supabase project. Use the **service role** only for seeding; exercise queries with user JWTs / authenticated sessions.

## Seed

1. Create auth users `user_a@example.com` and `user_b@example.com`.
2. Insert profiles:
   - `user_a` role `client`
   - `user_b` role `client`
3. Insert clients:
   - Client A email `client-a@example.com`
   - Client B email `client-b@example.com`
4. Insert `client_memberships` mapping each user to their client.
5. Insert one `projects` row per client.

## Assertions

| Actor | Action | Expected |
|-------|--------|----------|
| user_a | `SELECT * FROM projects WHERE client_id = client_b` | 0 rows |
| user_a | `UPDATE projects SET name = 'x' WHERE client_id = client_b` | 0 rows updated |
| user_a | `DELETE FROM projects WHERE client_id = client_b` | 0 rows deleted |
| user_a | `SELECT * FROM workflow_runs` | denied / 0 rows (agency only) |
| user_a | `SELECT * FROM integration_settings` | denied / 0 rows |
| user_b | `SELECT * FROM projects WHERE client_id = client_a` | 0 rows |
| agency_admin | `SELECT` both clients' projects | allowed |

Permanent client UUID must remain unchanged when Client A email is updated; a row must appear in `client_email_history`.
