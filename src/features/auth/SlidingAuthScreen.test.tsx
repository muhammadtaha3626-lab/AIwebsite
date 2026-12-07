import type { ReactNode } from "react";
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { ThemeProvider } from "@mui/material/styles";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { appTheme } from "@/theme/appTheme";
import { SlidingAuthScreen } from "./SlidingAuthScreen";

const nav = vi.hoisted(() => ({ pathname: "/login" }));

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

vi.mock("./actions", () => ({
  loginAction: vi.fn(),
  registerSignupRequestAction: vi.fn(),
}));

function renderScreen() {
  return render(
    <ThemeProvider theme={appTheme}>
      <SlidingAuthScreen />
    </ThemeProvider>,
  );
}

describe("SlidingAuthScreen", () => {
  beforeEach(() => {
    nav.pathname = "/login";
  });

  afterEach(() => {
    cleanup();
  });

  it("shows the sign-in form and the sign-up panel", () => {
    renderScreen();
    expect(
      screen.getByRole("heading", { name: "Sign in to Your Account" }),
    ).toBeVisible();
    expect(screen.getByRole("heading", { name: "Hello, Friend!" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Sign up" })).toHaveAttribute(
      "href",
      "/register",
    );
    expect(screen.getByRole("link", { name: "Forgot your password?" })).toHaveAttribute(
      "href",
      "/forgot-password",
    );
    expect(
      screen.queryByRole("heading", { name: "Create Account" }),
    ).not.toBeInTheDocument();
  });

  it("shows the signup request form when the sign-up route is active", () => {
    nav.pathname = "/register";
    renderScreen();
    expect(screen.getByRole("heading", { name: "Create Account" })).toBeVisible();
    expect(
      screen.getByText(
        "Request access — agency staff will verify before activation",
      ),
    ).toBeVisible();
    expect(
      screen.queryByRole("textbox", { name: "Invitation token" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Welcome Back!" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/login",
    );
    expect(
      screen.queryByRole("heading", { name: "Sign in to Your Account" }),
    ).not.toBeInTheDocument();
  });
});
