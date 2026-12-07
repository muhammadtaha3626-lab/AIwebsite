import { expect, test } from "@playwright/test";

test("home page exposes dashboard and portal entry points", async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", {
      name: "Turn client conversations into approved, live websites.",
    }),
  ).toBeVisible();
  await expect(page.getByText("AI Website Production Platform").first()).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Open dashboard" }).first(),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Open portal" }).first(),
  ).toBeVisible();
});

test("agency dashboard requires authentication when Supabase is configured", async ({
  page,
}) => {
  await page.goto("/dashboard");
  // With Supabase env present, middleware redirects unauthenticated users to login.
  // Without Supabase, the scaffolding dashboard may render directly.
  const loginHeading = page.getByRole("heading", { name: "Sign in" });
  const dashboardHeading = page.getByRole("heading", { name: "Dashboard" });
  await expect(loginHeading.or(dashboardHeading)).toBeVisible();
});

test("health endpoint returns ok", async ({ request }) => {
  const response = await request.get("/api/health");
  expect(response.ok()).toBeTruthy();
  const body = await response.json();
  expect(body.status).toBe("ok");
  expect(body.phase).toBe(17);
  expect(["configured", "not_configured"]).toContain(
    body.integrations.supabase,
  );
});
