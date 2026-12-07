"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import DashboardRoundedIcon from "@mui/icons-material/DashboardRounded";
import MoreVertIcon from "@mui/icons-material/MoreVert";
import {
  Avatar,
  Box,
  Divider,
  Drawer,
  IconButton,
  List,
  ListItem,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Menu,
  Stack,
  Typography,
} from "@mui/material";
import { alpha } from "@mui/material/styles";
import type { NavItem } from "@/config/navigation";
import { DRAWER_WIDTH } from "@/theme/appTheme";
import type { AppRole } from "@/types/database";
import { LogoutButton } from "./LogoutButton";

type SideNavProps = {
  title: string;
  subtitle?: string;
  items: NavItem[];
  mobileOpen: boolean;
  onClose: () => void;
  userEmail?: string | null;
  userRole?: AppRole | null;
};

function isSelected(pathname: string, href: string, items: NavItem[]) {
  if (pathname === href) return true;
  if (!pathname.startsWith(`${href}/`)) return false;
  return !items.some(
    (item) =>
      item.href !== href &&
      item.href.startsWith(`${href}/`) &&
      (pathname === item.href || pathname.startsWith(`${item.href}/`)),
  );
}

function initials(email?: string | null) {
  const local = email?.split("@")[0] ?? "";
  const parts = local.split(/[.\-_]/).filter(Boolean);
  const letters = `${parts[0]?.[0] ?? ""}${parts[1]?.[0] ?? ""}`;
  return (letters || local.slice(0, 2) || "?").toUpperCase();
}

function roleLabel(role?: AppRole | null) {
  switch (role) {
    case "agency_admin":
      return "Agency admin";
    case "agency_staff":
      return "Agency staff";
    case "client":
      return "Client";
    default:
      return "No session";
  }
}

function DrawerContent({
  title,
  subtitle,
  items,
  onClose,
  userEmail,
  userRole,
}: Omit<SideNavProps, "mobileOpen">) {
  const pathname = usePathname();
  const [accountAnchor, setAccountAnchor] = React.useState<null | HTMLElement>(
    null,
  );
  const mainItems = items.filter((item) => !item.href.endsWith("/settings"));
  const secondaryItems = items.filter((item) => item.href.endsWith("/settings"));

  const renderItems = (list: NavItem[]) =>
    list.map((item) => {
      const Icon = item.icon;
      const selected = isSelected(pathname, item.href, items);
      return (
        <ListItem key={item.href} disablePadding sx={{ display: "block" }}>
          <ListItemButton
            component={Link}
            href={item.href}
            selected={selected}
            onClick={onClose}
            sx={{
              borderRadius: 2,
              px: 1.5,
              py: 0.75,
              "&.Mui-selected": {
                bgcolor: (theme) => alpha(theme.palette.primary.main, 0.12),
                color: "primary.main",
                "& .MuiListItemIcon-root": { color: "primary.main" },
              },
            }}
          >
            <ListItemIcon sx={{ minWidth: 36 }}>
              <Icon fontSize="small" />
            </ListItemIcon>
            <ListItemText
              primary={item.label}
              slotProps={{ primary: { sx: { fontSize: 14, fontWeight: 500 } } }}
            />
          </ListItemButton>
        </ListItem>
      );
    });

  return (
    <Box sx={{ display: "flex", flexDirection: "column", height: "100%" }}>
      <Stack direction="row" spacing={1.25} alignItems="center" sx={{ p: 1.5 }}>
        <Box
          sx={{
            width: 28,
            height: 28,
            borderRadius: "999px",
            display: "grid",
            placeItems: "center",
            color: "primary.contrastText",
            bgcolor: "primary.main",
            flexShrink: 0,
          }}
        >
          <DashboardRoundedIcon sx={{ fontSize: 16 }} />
        </Box>
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="subtitle2" noWrap>
            {title}
          </Typography>
          {subtitle ? (
            <Typography variant="caption" color="text.secondary" noWrap>
              {subtitle}
            </Typography>
          ) : null}
        </Box>
      </Stack>
      <Divider />
      <Box sx={{ overflow: "auto", flex: 1, display: "flex", flexDirection: "column" }}>
        <Stack sx={{ flexGrow: 1, p: 1, justifyContent: "space-between" }}>
          <List dense disablePadding>
            {renderItems(mainItems)}
          </List>
          {secondaryItems.length ? (
            <List dense disablePadding>
              {renderItems(secondaryItems)}
            </List>
          ) : null}
        </Stack>
      </Box>
      <Stack
        direction="row"
        sx={{
          p: 2,
          gap: 1,
          alignItems: "center",
          borderTop: "1px solid",
          borderColor: "divider",
        }}
      >
        <Avatar sx={{ width: 36, height: 36, bgcolor: "primary.main", fontSize: 14 }}>
          {initials(userEmail)}
        </Avatar>
        <Box sx={{ mr: "auto", minWidth: 0 }}>
          <Typography variant="body2" noWrap sx={{ fontWeight: 500, lineHeight: "16px" }}>
            {userEmail?.split("@")[0] || "Signed out"}
          </Typography>
          <Typography variant="caption" color="text.secondary" noWrap>
            {userEmail ?? roleLabel(userRole)}
          </Typography>
        </Box>
        <IconButton
          size="small"
          aria-label="Account menu"
          onClick={(event) => setAccountAnchor(event.currentTarget)}
        >
          <MoreVertIcon fontSize="small" />
        </IconButton>
        <Menu
          anchorEl={accountAnchor}
          open={Boolean(accountAnchor)}
          onClose={() => setAccountAnchor(null)}
        >
          <Box sx={{ px: 2, py: 1 }}>
            <Typography variant="caption" color="text.secondary">
              {roleLabel(userRole)}
            </Typography>
          </Box>
          <Divider />
          <LogoutButton />
        </Menu>
      </Stack>
    </Box>
  );
}

export function SideNav(props: SideNavProps) {
  const paperSx = {
    width: DRAWER_WIDTH,
    boxSizing: "border-box",
    backgroundColor: "background.paper",
    backgroundImage: "none",
    borderRight: 1,
    borderColor: "divider",
  };

  return (
    <Box
      component="nav"
      aria-label="Sidebar navigation"
      sx={{ width: { md: DRAWER_WIDTH }, flexShrink: { md: 0 } }}
    >
      <Drawer
        variant="temporary"
        open={props.mobileOpen}
        onClose={props.onClose}
        ModalProps={{ keepMounted: true }}
        sx={{
          display: { xs: "block", md: "none" },
          "& .MuiDrawer-paper": paperSx,
        }}
      >
        <DrawerContent {...props} />
      </Drawer>
      <Drawer
        variant="permanent"
        open
        sx={{
          display: { xs: "none", md: "block" },
          "& .MuiDrawer-paper": paperSx,
        }}
      >
        <DrawerContent {...props} />
      </Drawer>
    </Box>
  );
}
