import { describe, expect, it } from "vitest";
import {
  applySurgicalHtmlRevision,
  parseAddNavIntent,
  parseRenameIntent,
} from "./surgicalHtmlRevision";

describe("parseRenameIntent", () => {
  it("parses typo'd navbar rename requests", () => {
    expect(
      parseRenameIntent(
        "can you chnage the name listing to testing in navbar?",
      ),
    ).toEqual({ from: "listing", to: "testing" });
  });
});

describe("parseAddNavIntent", () => {
  it("parses typo'd add-navbar-name requests", () => {
    expect(
      parseAddNavIntent("can you add onr more navbar name tahatest"),
    ).toEqual({ label: "tahatest" });
  });
});

describe("applySurgicalHtmlRevision", () => {
  it("renames Listings in the nav without touching body copy", () => {
    const html = `<!doctype html><html><body>
      <nav><a href="#home">Home</a><a href="#listings">Listings</a><a href="#about">About</a></nav>
      <main><p>Browse our listings today.</p></main>
    </body></html>`;
    const result = applySurgicalHtmlRevision(
      html,
      "can you chnage the name listing to testing in navbar?",
    );
    expect(result.applied).toBe(true);
    expect(result.html).toContain(">testing</a>");
    expect(result.html).not.toMatch(/<nav[\s\S]*>Listings</i);
    expect(result.html).toContain("Browse our listings today.");
  });

  it("adds a navbar item instantly", () => {
    const html = `<!doctype html><html><body>
      <nav><a href="#home">Home</a><a href="#listings">Listings</a><a href="#contact">Contact</a></nav>
    </body></html>`;
    const result = applySurgicalHtmlRevision(
      html,
      "can you add onr more navbar name tahatest",
    );
    expect(result.applied).toBe(true);
    expect(result.html).toMatch(/<nav[\s\S]*>tahatest<\/a>/i);
    expect(result.html).toContain('href="#tahatest"');
  });
});
