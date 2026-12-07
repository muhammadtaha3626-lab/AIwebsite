"use client";

import * as React from "react";
import { Box, Stack } from "@mui/material";
import { SideNav } from "./SideNav";
import { TopBar } from "./TopBar";
import { BreadcrumbsNav } from "./BreadcrumbsNav";
import { ColorModeToggle, NotificationButton } from "./ShellActions";
import type { NavItem } from "@/config/navigation";
import type { AppRole } from "@/types/database";

type AppShellProps = {
  title: string;
  navTitle: string;
  navSubtitle?: string;
  navItems: NavItem[];
  userEmail?: string | null;
  userRole?: AppRole | null;
  children: React.ReactNode;
};

export function AppShell({
  title,
  navTitle,
  navSubtitle,
  navItems,
  userEmail,
  userRole,
  children,
}: AppShellProps) {
  const [mobileOpen, setMobileOpen] = React.useState(false);

  return (
    <Box sx={{ display: "flex", minHeight: "100vh" }}>
      <TopBar title={title} onMenuClick={() => setMobileOpen(true)} />
      <SideNav
        title={navTitle}
        subtitle={navSubtitle}
        items={navItems}
        mobileOpen={mobileOpen}
        onClose={() => setMobileOpen(false)}
        userEmail={userEmail}
        userRole={userRole}
      />
      <Box
        component="main"
        sx={{
          flexGrow: 1,
          minWidth: 0,
          overflow: "auto",
          bgcolor: "background.default",
        }}
      >
        <Stack
          spacing={2}
          sx={{
            alignItems: "center",
            mx: { xs: 2, sm: 3 },
            pb: 5,
            mt: { xs: 8, md: 0 },
          }}
        >
          <Stack
            direction="row"
            spacing={2}
            sx={{
              width: "100%",
              maxWidth: 1700,
              alignItems: "center",
              justifyContent: "space-between",
              pt: { xs: 1, md: 1.5 },
            }}
          >
            <BreadcrumbsNav />
            <Stack
              direction="row"
              sx={{ display: { xs: "none", md: "flex" }, gap: 0.5 }}
            >
              <NotificationButton />
              <ColorModeToggle />
            </Stack>
          </Stack>
          <Box sx={{ width: "100%", maxWidth: 1700 }}>{children}</Box>
        </Stack>
      </Box>
    </Box>
  );
}
