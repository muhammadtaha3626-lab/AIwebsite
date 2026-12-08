"use client";

import MenuRoundedIcon from "@mui/icons-material/MenuRounded";
import { AppBar, IconButton, Stack, Toolbar } from "@mui/material";
import { BrandLogo } from "@/components/brand/BrandLogo";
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
        <Stack
          direction="row"
          sx={{ flexGrow: 1, minWidth: 0, alignItems: "center" }}
          aria-label={title}
        >
          <BrandLogo variant="full" height={32} />
        </Stack>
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
