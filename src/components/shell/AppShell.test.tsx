import type { ReactNode } from "react";
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ThemeProvider } from "@mui/material/styles";
import { afterEach, describe, expect, it, vi } from "vitest";
import { appTheme } from "@/theme/appTheme";
import { agencyNavItems, portalNavItems } from "@/config/navigation";
import { AppShell } from "./AppShell";

const nav = vi.hoisted(() => ({ pathname: "/dashboard" }));

vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...props
  }: {
    href: string;
    children: ReactNode;
  }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

vi.mock("@/features/auth/actions", () => ({
  logoutAction: vi.fn(),
}));

function renderShell(kind: "agency" | "portal") {
  const portal = kind === "portal";
  return render(
    <ThemeProvider theme={appTheme}>
      <AppShell
        title={portal ? "Client portal" : "Agency"}
        navTitle={portal ? "Client portal" : "Agency"}
        navSubtitle={portal ? "Your projects" : "Admin console"}
        navItems={portal ? portalNavItems : agencyNavItems}
        userEmail={portal ? "client@example.com" : "admin@example.com"}
        userRole={portal ? "client" : "agency_admin"}
      >
        <h1>{portal ? "Overview" : "Dashboard"}</h1>
      </AppShell>
    </ThemeProvider>,
  );
}

describe("AppShell dashboard template", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders the agency console navigation", () => {
    nav.pathname = "/dashboard";
    renderShell("agency");
    expect(screen.getByRole("navigation", { name: "Sidebar navigation" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Dashboard" })).toHaveAttribute(
      "href",
      "/dashboard",
    );
    expect(screen.getByRole("link", { name: "Clients" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Signup requests" })).toHaveAttribute(
      "href",
      "/signup-requests",
    );
    expect(screen.getByRole("link", { name: "Design Review" })).toBeVisible();
    expect(screen.queryByRole("link", { name: "Meetings" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Settings" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Assets" })).not.toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: "Account menu" })[0]!);
    expect(screen.getByRole("menuitem", { name: "Sign out" })).toBeVisible();
  });

  it("renders the client portal navigation without agency tools", () => {
    nav.pathname = "/portal";
    renderShell("portal");
    expect(screen.getByRole("link", { name: "Overview" })).toHaveAttribute(
      "href",
      "/portal",
    );
    expect(screen.getByRole("link", { name: "Assets" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Design Review" })).toHaveAttribute(
      "href",
      "/portal/design-review",
    );
    expect(screen.queryByRole("link", { name: "Approvals" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Notifications" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "AI Studio" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Settings" })).not.toBeInTheDocument();
    expect(screen.getAllByText("client").length).toBeGreaterThan(0);
  });
});
