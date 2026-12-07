import { describe, expect, it } from "vitest";
import {
  canAccessAgencyPath,
  homePathForRole,
  isAgencyInternalPath,
  navigationForRole,
  postLoginPath,
} from "./roles";

describe("auth roles", () => {
  it("routes clients to portal and agencies to dashboard", () => {
    expect(homePathForRole("client")).toBe("/portal");
    expect(homePathForRole("agency_admin")).toBe("/dashboard");
    expect(homePathForRole("agency_staff")).toBe("/dashboard");
  });

  it("sends a successful sign-in to an allowed in-app path", () => {
    expect(postLoginPath("agency_admin", "/clients/abc")).toBe("/clients/abc");
    expect(postLoginPath("agency_staff", "")).toBe("/dashboard");
    expect(postLoginPath("agency_admin", "https://evil.example")).toBe("/dashboard");
    expect(postLoginPath("agency_admin", "//evil.example")).toBe("/dashboard");
    expect(postLoginPath("client", "/dashboard")).toBe("/portal");
    expect(postLoginPath("client", "/portal/files")).toBe("/portal/files");
    expect(postLoginPath(null, "/dashboard")).toBe("/login");
  });

  it("blocks clients from agency paths", () => {
    expect(canAccessAgencyPath("client")).toBe(false);
    expect(canAccessAgencyPath("agency_staff")).toBe(true);
  });

  it("marks workflow/settings as agency-internal", () => {
    expect(isAgencyInternalPath("/automations")).toBe(true);
    expect(isAgencyInternalPath("/settings")).toBe(true);
    expect(isAgencyInternalPath("/clients")).toBe(false);
  });

  it("gives clients portal navigation only", () => {
    const items = navigationForRole("client");
    expect(items.every((item) => item.href.startsWith("/portal"))).toBe(true);
  });
});
