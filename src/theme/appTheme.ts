"use client";

import { createTheme, alpha } from "@mui/material/styles";

/**
 * Central theme adapted from the official free MUI Dashboard template (MIT License).
 * Source: https://github.com/mui/material-ui/tree/master/docs/data/material/getting-started/templates/dashboard
 * Material UI LICENSE: https://github.com/mui/material-ui/blob/master/LICENSE
 *
 * Palette: light = white + blue; dark = black + blue. Used across landing, auth, and shells.
 */
export const appTheme = createTheme({
  cssVariables: {
    colorSchemeSelector: "data-mui-color-scheme",
  },
  colorSchemes: {
    light: {
      palette: {
        primary: {
          main: "#2563EB",
          light: "#60A5FA",
          dark: "#1D4ED8",
          contrastText: "#FFFFFF",
        },
        secondary: {
          main: "#3B82F6",
          light: "#93C5FD",
          dark: "#1E40AF",
          contrastText: "#FFFFFF",
        },
        background: { default: "#FFFFFF", paper: "#FFFFFF" },
        text: { primary: "#0F172A", secondary: "#64748B" },
        divider: alpha("#2563EB", 0.12),
        success: { main: "#059669" },
      },
    },
    dark: {
      palette: {
        primary: {
          main: "#4A86F7",
          light: "#93C5FD",
          dark: "#2563EB",
          contrastText: "#FFFFFF",
        },
        secondary: {
          main: "#60A5FA",
          light: "#BFDBFE",
          dark: "#3B82F6",
          contrastText: "#0B0D11",
        },
        background: { default: "#0B0D11", paper: "#12151C" },
        text: { primary: "#F4F7FB", secondary: "#9AA3B2" },
        divider: alpha("#4A86F7", 0.2),
        success: { main: "#3DDC97" },
      },
    },
  },
  typography: {
    fontFamily: ["Roboto", "Helvetica", "Arial", "sans-serif"].join(","),
    h3: { fontWeight: 700, letterSpacing: "-0.02em" },
    h4: { fontWeight: 700, letterSpacing: "-0.01em" },
    h5: { fontWeight: 600 },
    h6: { fontWeight: 600 },
    subtitle2: { fontWeight: 600 },
    button: { textTransform: "none", fontWeight: 600 },
  },
  shape: { borderRadius: 10 },
  spacing: 8,
  components: {
    MuiButton: {
      defaultProps: { disableElevation: true },
    },
    MuiCard: {
      defaultProps: { elevation: 0 },
      styleOverrides: {
        root: ({ theme }) => ({
          border: `1px solid ${theme.palette.divider}`,
          backgroundImage: "none",
        }),
      },
    },
    MuiDrawer: {
      styleOverrides: {
        paper: { backgroundImage: "none" },
      },
    },
    MuiAppBar: {
      styleOverrides: {
        root: {
          backgroundImage: "none",
        },
      },
    },
  },
});

/** Official free dashboard template drawer width. */
export const DRAWER_WIDTH = 240;
