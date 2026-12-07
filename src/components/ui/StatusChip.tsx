import { Chip } from "@mui/material";

const colorMap = {
  active: "success",
  pending: "warning",
  archived: "default",
  running: "info",
  failed: "error",
  approved: "success",
  draft: "default",
  ready: "success",
  awaiting_approval: "warning",
  rejected: "error",
  generating: "info",
  rendering: "info",
  queued: "warning",
  provisioning: "info",
  not_configured: "default",
  not_started: "default",
} as const;

type StatusChipProps = {
  status: keyof typeof colorMap | string;
  label?: string;
};

export function StatusChip({ status, label }: StatusChipProps) {
  const key = status.toLowerCase() as keyof typeof colorMap;
  const color = colorMap[key] ?? "default";
  return (
    <Chip
      size="small"
      label={label ?? status}
      color={color}
      variant={color === "default" ? "outlined" : "filled"}
    />
  );
}
