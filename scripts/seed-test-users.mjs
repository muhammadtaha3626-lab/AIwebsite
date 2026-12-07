#!/usr/bin/env node
/**
 * Seed five disposable test users (auth + profiles + clients/memberships).
 * Uses SUPABASE_SERVICE_ROLE_KEY — never expose that key to the browser.
 *
 * Usage:
 *   node --env-file=.env.local scripts/seed-test-users.mjs
 */
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !serviceKey) {
  console.error(
    "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.",
  );
  process.exit(1);
}

const PASSWORD = "TestPassword123!";

/** Fixed UUIDs so re-runs stay idempotent for client rows. */
const CLIENT_A_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const CLIENT_B_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

const USERS = [
  {
    email: "admin@test.aiwp.local",
    fullName: "Test Agency Admin",
    role: "agency_admin",
  },
  {
    email: "staff@test.aiwp.local",
    fullName: "Test Agency Staff",
    role: "agency_staff",
    staffClients: [CLIENT_A_ID, CLIENT_B_ID],
  },
  {
    email: "staff-limited@test.aiwp.local",
    fullName: "Test Limited Staff",
    role: "agency_staff",
    staffClients: [CLIENT_A_ID],
  },
  {
    email: "client-a@test.aiwp.local",
    fullName: "Test Client A",
    role: "client",
    clientId: CLIENT_A_ID,
    membershipRole: "owner",
  },
  {
    email: "client-b@test.aiwp.local",
    fullName: "Test Client B",
    role: "client",
    clientId: CLIENT_B_ID,
    membershipRole: "owner",
  },
];

const supabase = createClient(url, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

async function findUserByEmail(email) {
  const normalized = email.toLowerCase();
  let page = 1;
  const perPage = 200;
  for (;;) {
    const { data, error } = await supabase.auth.admin.listUsers({
      page,
      perPage,
    });
    if (error) throw error;
    const hit = data.users.find((u) => u.email?.toLowerCase() === normalized);
    if (hit) return hit;
    if (data.users.length < perPage) return null;
    page += 1;
  }
}

async function ensureAuthUser(email, password) {
  const existing = await findUserByEmail(email);
  if (existing) {
    const { data, error } = await supabase.auth.admin.updateUserById(
      existing.id,
      { password, email_confirm: true },
    );
    if (error) throw error;
    return { user: data.user, created: false };
  }

  const { data, error } = await supabase.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (error) throw error;
  return { user: data.user, created: true };
}

async function ensureClients() {
  const rows = [
    {
      id: CLIENT_A_ID,
      email: "client-a-org@test.aiwp.local",
      display_name: "Test Client A Org",
      status: "active",
    },
    {
      id: CLIENT_B_ID,
      email: "client-b-org@test.aiwp.local",
      display_name: "Test Client B Org",
      status: "active",
    },
  ];

  const { error } = await supabase.from("clients").upsert(rows, {
    onConflict: "id",
  });
  if (error) throw error;
}

async function seed() {
  await ensureClients();

  const results = [];

  for (const spec of USERS) {
    const { user, created } = await ensureAuthUser(spec.email, PASSWORD);

    const { error: profileError } = await supabase.from("profiles").upsert(
      {
        user_id: user.id,
        email: spec.email,
        full_name: spec.fullName,
        role: spec.role,
        is_active: true,
      },
      { onConflict: "user_id" },
    );
    if (profileError) throw profileError;

    if (spec.role === "client" && spec.clientId) {
      const { error: membershipError } = await supabase
        .from("client_memberships")
        .upsert(
          {
            client_id: spec.clientId,
            user_id: user.id,
            membership_role: spec.membershipRole ?? "member",
          },
          { onConflict: "client_id,user_id" },
        );
      if (membershipError) throw membershipError;
    }

    if (spec.role === "agency_staff" && spec.staffClients?.length) {
      for (const clientId of spec.staffClients) {
        const { error: grantError } = await supabase
          .from("staff_client_access")
          .upsert(
            {
              client_id: clientId,
              user_id: user.id,
              can_write: true,
            },
            { onConflict: "client_id,user_id" },
          );
        if (grantError) throw grantError;
      }
    }

    results.push({
      email: spec.email,
      password: PASSWORD,
      role: spec.role,
      userId: user.id,
      auth: created ? "created" : "updated",
    });
  }

  console.log(JSON.stringify({ ok: true, users: results }, null, 2));
}

seed().catch((err) => {
  console.error(err);
  process.exit(1);
});
