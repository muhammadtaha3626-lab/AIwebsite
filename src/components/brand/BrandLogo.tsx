"use client";

import { Box } from "@mui/material";

type BrandLogoProps = {
  /** Full wordmark for sidebar / headers; mark for compact slots. */
  variant?: "full" | "mark";
  height?: number;
  alt?: string;
};

const SRC = {
  full: "/brand/proweb365-logo.jpg",
  mark: "/brand/proweb365-mark.png",
} as const;

/** Agency ProWeb365 logo for dashboard chrome. */
export function BrandLogo({
  variant = "full",
  height = variant === "full" ? 40 : 28,
  alt = "ProWeb365",
}: BrandLogoProps) {
  const aspect = variant === "full" ? 1024 / 353 : 1;
  const width = Math.round(height * aspect);

  return (
    <Box
      component="img"
      src={SRC[variant]}
      alt={alt}
      width={width}
      height={height}
      sx={{
        display: "block",
        height,
        width: "auto",
        maxWidth: "100%",
        objectFit: "contain",
        borderRadius: variant === "mark" ? "50%" : 1,
      }}
    />
  );
}
