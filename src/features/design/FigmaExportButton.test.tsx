import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ThemeProvider } from "@mui/material/styles";
import { afterEach, describe, expect, it, vi } from "vitest";
import { appTheme } from "@/theme/appTheme";
import { FigmaExportButton } from "./FigmaExportButton";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderButton(disabled = false) {
  return render(
    <ThemeProvider theme={appTheme}>
      <FigmaExportButton conceptId="11111111-1111-4111-8111-111111111111" disabled={disabled} />
    </ThemeProvider>,
  );
}

describe("FigmaExportButton", () => {
  it("stays closed when the design has no HTML", () => {
    renderButton(true);
    expect(screen.getByRole("button", { name: "Export to Figma" })).toBeDisabled();
  });

  it("creates an export job and shows the plugin instructions", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        projectId: "project-1",
        projectName: "Client Website",
        exportToken: "token-value",
        expiresAt: "2026-12-15T12:15:00.000Z",
        appOrigin: "http://localhost:3000",
        pages: [
          { id: "home", name: "Home" },
          { id: "about", name: "About" },
        ],
        instructions: ["Run AIWP Export to Figma."],
        delivered: false,
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    renderButton(false);
    fireEvent.click(screen.getByRole("button", { name: "Export to Figma" }));

    expect(await screen.findByText("Client Website · Home, About")).toBeInTheDocument();
    expect(screen.getByDisplayValue("token-value")).toBeInTheDocument();
    expect(screen.getByText("Run AIWP Export to Figma.")).toBeInTheDocument();
    expect(
      screen.getByText("Open AI Website Importer in Figma and leave it open, then click Export to Figma again."),
    ).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/figma-export",
      expect.objectContaining({ method: "POST" }),
    );
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Copy URL and token" })).toBeEnabled();
    });
  });
});
