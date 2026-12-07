"use client";

import MenuRoundedIcon from "@mui/icons-material/MenuRounded";
import { AppBar, IconButton, Stack, Toolbar, Typography } from "@mui/material";
import { ColorModeToggle, NotificationButton } from "./ShellActions";

type TopBarProps = {
  title: string;
  onMenuClick: () => void;
};

/** Mobile bar from the official dashboard template. Desktop uses the in-page header. */
export function TopBar({ title, onMenuClick }: TopBarProps) {
  return (
    <AppBar
      position="fixed"
      color="inherit"
      elevation={0}
      sx={{
        display: { xs: "auto", md: "none" },
        bgcolor: "background.paper",
        backgroundImage: "none",
        borderBottom: "1px solid",
        borderColor: "divider",
      }}
    >
      <Toolbar sx={{ gap: 1 }}>
        <Typography variant="h6" component="div" sx={{ flexGrow: 1 }} noWrap>
          {title}
        </Typography>
        <NotificationButton />
        <ColorModeToggle />
        <Stack direction="row" sx={{ alignItems: "center" }}>
          <IconButton
            color="inherit"
            onClick={onMenuClick}
            aria-label="Open navigation"
          >
            <MenuRoundedIcon />
          </IconButton>
        </Stack>
      </Toolbar>
    </AppBar>
  );
}
