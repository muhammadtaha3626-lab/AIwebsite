import DashboardOutlinedIcon from "@mui/icons-material/DashboardOutlined";
import PeopleOutlinedIcon from "@mui/icons-material/PeopleOutlined";
import PreviewOutlinedIcon from "@mui/icons-material/PreviewOutlined";
import CloudUploadOutlinedIcon from "@mui/icons-material/CloudUploadOutlined";
import HowToRegOutlinedIcon from "@mui/icons-material/HowToRegOutlined";
import type { SvgIconComponent } from "@mui/icons-material";

export type NavItem = {
  label: string;
  href: string;
  icon: SvgIconComponent;
};

export const agencyNavItems: NavItem[] = [
  { label: "Dashboard", href: "/dashboard", icon: DashboardOutlinedIcon },
  { label: "Clients", href: "/clients", icon: PeopleOutlinedIcon },
  {
    label: "Signup requests",
    href: "/signup-requests",
    icon: HowToRegOutlinedIcon,
  },
  { label: "Design Review", href: "/design-review", icon: PreviewOutlinedIcon },
];

/** Simpler client portal navigation — no agency internals. */
export const portalNavItems: NavItem[] = [
  { label: "Overview", href: "/portal", icon: DashboardOutlinedIcon },
  { label: "Assets", href: "/portal/assets", icon: CloudUploadOutlinedIcon },
  { label: "Design Review", href: "/portal/design-review", icon: PreviewOutlinedIcon },
];
