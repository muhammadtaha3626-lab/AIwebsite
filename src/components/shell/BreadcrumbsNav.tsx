"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Breadcrumbs, Typography, Link as MuiLink } from "@mui/material";

function labelFor(segment: string): string {
  return segment
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function BreadcrumbsNav() {
  const pathname = usePathname();
  const segments = pathname.split("/").filter(Boolean);

  if (segments.length === 0) {
    return null;
  }

  return (
    <Breadcrumbs aria-label="Breadcrumb">
      {segments.map((segment, index) => {
        const href = `/${segments.slice(0, index + 1).join("/")}`;
        const isLast = index === segments.length - 1;
        const label = labelFor(segment);

        if (isLast) {
          return (
            <Typography key={href} color="text.primary" variant="body2">
              {label}
            </Typography>
          );
        }

        return (
          <MuiLink
            key={href}
            component={Link}
            href={href}
            underline="hover"
            color="inherit"
            variant="body2"
          >
            {label}
          </MuiLink>
        );
      })}
    </Breadcrumbs>
  );
}
