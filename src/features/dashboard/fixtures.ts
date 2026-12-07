/**
 * Development fixtures only — clearly labelled.
 * These are NOT production metrics and must not be presented as live data.
 */

export const FIXTURE_BANNER =
  "Development fixtures — not production statistics. Integrations remain not_configured.";

export type FixtureStat = {
  id: string;
  label: string;
  value: string;
  helper: string;
};

export const dashboardStatFixtures: FixtureStat[] = [
  {
    id: "clients",
    label: "Total clients",
    value: "12",
    helper: "Fixture count",
  },
  {
    id: "projects",
    label: "Active website projects",
    value: "7",
    helper: "Fixture count",
  },
  {
    id: "approvals",
    label: "Pending approvals",
    value: "3",
    helper: "Fixture count",
  },
  {
    id: "running",
    label: "Running workflows",
    value: "2",
    helper: "Fixture · n8n not_configured",
  },
  {
    id: "failed",
    label: "Failed workflows",
    value: "1",
    helper: "Fixture · n8n not_configured",
  },
  {
    id: "versions",
    label: "Recent website versions",
    value: "18",
    helper: "Fixture count",
  },
];

export type FixtureClientRow = {
  id: string;
  email: string;
  displayName: string;
  projects: number;
  status: "active" | "pending" | "archived";
};

export const clientTableFixtures: FixtureClientRow[] = [
  {
    id: "dev-client-001",
    email: "acme@example.com",
    displayName: "Acme Demo (fixture)",
    projects: 2,
    status: "active",
  },
  {
    id: "dev-client-002",
    email: "northwind@example.com",
    displayName: "Northwind Demo (fixture)",
    projects: 1,
    status: "pending",
  },
  {
    id: "dev-client-003",
    email: "contoso@example.com",
    displayName: "Contoso Demo (fixture)",
    projects: 0,
    status: "archived",
  },
];

export type FixtureNotification = {
  id: string;
  title: string;
  body: string;
  createdAt: string;
};

export const notificationFixtures: FixtureNotification[] = [
  {
    id: "dev-notif-1",
    title: "Fixture: approval waiting",
    body: "A development fixture approval is pending review.",
    createdAt: "Just now",
  },
  {
    id: "dev-notif-2",
    title: "Fixture: workflow placeholder",
    body: "n8n remains not_configured — this is sample UI only.",
    createdAt: "1h ago",
  },
];
