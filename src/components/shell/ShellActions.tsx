"use client";

import * as React from "react";
import DarkModeOutlinedIcon from "@mui/icons-material/DarkModeOutlined";
import LightModeOutlinedIcon from "@mui/icons-material/LightModeOutlined";
import NotificationsNoneOutlinedIcon from "@mui/icons-material/NotificationsNoneOutlined";
import {
  Badge,
  Box,
  Divider,
  IconButton,
  ListItemText,
  Menu,
  MenuItem,
  Tooltip,
  Typography,
  useColorScheme,
} from "@mui/material";
import { notificationFixtures } from "@/features/dashboard/fixtures";

type LiveNotification = {
  id: string;
  title: string;
  body: string;
  created_at: string;
  read_at: string | null;
  related_signup_request_id: string | null;
};

export function ColorModeToggle() {
  const { mode, systemMode, setMode } = useColorScheme();
  const resolved = mode === "system" ? systemMode : mode;
  const isDark = resolved === "dark";

  return (
    <Tooltip title={isDark ? "Switch to light mode" : "Switch to dark mode"}>
      <IconButton
        color="inherit"
        onClick={() => setMode(isDark ? "light" : "dark")}
        aria-label="Toggle color mode"
      >
        {isDark ? <LightModeOutlinedIcon /> : <DarkModeOutlinedIcon />}
      </IconButton>
    </Tooltip>
  );
}

export function NotificationButton() {
  const [anchor, setAnchor] = React.useState<null | HTMLElement>(null);
  const [live, setLive] = React.useState<LiveNotification[] | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    // Defer so first paint / route data are not competing with the shell badge.
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const res = await fetch("/api/v1/agency/notifications");
          if (!res.ok) return;
          const body = await res.json();
          if (!cancelled) {
            setLive(body.notifications ?? []);
          }
        } catch {
          // Keep fixture fallback when agency notifications are unavailable.
        }
      })();
    }, 800);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, []);

  const usingLive = live !== null;
  const unread = usingLive
    ? live.filter((item) => !item.read_at).length
    : notificationFixtures.length;

  return (
    <>
      <Tooltip
        title={usingLive ? "Notifications" : "Notifications (fixtures)"}
      >
        <IconButton
          color="inherit"
          aria-label="Open notifications"
          onClick={(event) => setAnchor(event.currentTarget)}
        >
          <Badge badgeContent={unread} color="primary">
            <NotificationsNoneOutlinedIcon />
          </Badge>
        </IconButton>
      </Tooltip>
      <Menu
        anchorEl={anchor}
        open={Boolean(anchor)}
        onClose={() => setAnchor(null)}
        slotProps={{ paper: { sx: { width: 320, maxWidth: "100%" } } }}
      >
        <Box sx={{ px: 2, py: 1.5 }}>
          <Typography variant="subtitle2">Notifications</Typography>
          <Typography variant="caption" color="text.secondary">
            {usingLive
              ? "Signup verification and agency alerts"
              : "Development fixtures only"}
          </Typography>
        </Box>
        <Divider />
        {usingLive
          ? live.length === 0
            ? (
              <MenuItem disabled>
                <ListItemText primary="No notifications" />
              </MenuItem>
            )
            : live.map((item) => (
                <MenuItem
                  key={item.id}
                  onClick={() => {
                    setAnchor(null);
                    void fetch("/api/v1/agency/notifications", {
                      method: "PATCH",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ notificationId: item.id }),
                    }).then(() => {
                      setLive((prev) =>
                        prev
                          ? prev.map((row) =>
                              row.id === item.id
                                ? { ...row, read_at: new Date().toISOString() }
                                : row,
                            )
                          : prev,
                      );
                    });
                    if (item.related_signup_request_id) {
                      window.location.assign("/signup-requests");
                    }
                  }}
                >
                  <ListItemText
                    primary={item.title}
                    secondary={`${item.body} · ${new Date(item.created_at).toLocaleString()}`}
                  />
                </MenuItem>
              ))
          : notificationFixtures.map((item) => (
              <MenuItem key={item.id} onClick={() => setAnchor(null)}>
                <ListItemText
                  primary={item.title}
                  secondary={`${item.body} · ${item.createdAt}`}
                />
              </MenuItem>
            ))}
      </Menu>
    </>
  );
}
