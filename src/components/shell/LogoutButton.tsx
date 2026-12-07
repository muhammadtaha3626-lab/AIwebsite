"use client";

import LogoutOutlinedIcon from "@mui/icons-material/LogoutOutlined";
import { ListItemIcon, MenuItem } from "@mui/material";
import { logoutAction } from "@/features/auth/actions";

export function LogoutButton() {
  return (
    <form action={logoutAction}>
      <MenuItem component="button" type="submit" sx={{ width: "100%" }}>
        <ListItemIcon>
          <LogoutOutlinedIcon fontSize="small" />
        </ListItemIcon>
        Sign out
      </MenuItem>
    </form>
  );
}
