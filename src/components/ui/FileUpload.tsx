"use client";

import CloudUploadOutlinedIcon from "@mui/icons-material/CloudUploadOutlined";
import { Box, Button, Stack, Typography } from "@mui/material";

type FileUploadProps = {
  label?: string;
  helperText?: string;
  disabled?: boolean;
  onSelect?: (files: FileList | null) => void;
};

/** UI-only upload control. No backend upload in Phase 3. */
export function FileUpload({
  label = "Select files",
  helperText = "UI fixture only — uploads are not configured.",
  disabled = false,
  onSelect,
}: FileUploadProps) {
  return (
    <Box
      sx={{
        border: "1px dashed",
        borderColor: "divider",
        borderRadius: 2,
        p: 3,
        bgcolor: "background.paper",
      }}
    >
      <Stack spacing={1.5} alignItems="center" textAlign="center">
        <CloudUploadOutlinedIcon color="action" />
        <Button component="label" variant="outlined" disabled={disabled}>
          {label}
          <input
            hidden
            type="file"
            multiple
            onChange={(event) => onSelect?.(event.target.files)}
          />
        </Button>
        <Typography variant="caption" color="text.secondary">
          {helperText}
        </Typography>
      </Stack>
    </Box>
  );
}
