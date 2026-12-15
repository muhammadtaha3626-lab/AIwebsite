"use client";

import * as React from "react";
import {
  Alert,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";

type ExportJob = {
  projectId: string;
  projectName: string;
  exportToken: string;
  expiresAt: string;
  appOrigin: string;
  warnings?: string[];
  pages: Array<{ id: string; name: string }>;
  instructions: string[];
  delivered?: boolean;
  deliveryError?: string | null;
};

type Props = {
  conceptId: string;
  disabled?: boolean;
};

export function FigmaExportButton({ conceptId, disabled = false }: Props) {
  const [open, setOpen] = React.useState(false);
  const [status, setStatus] = React.useState<"idle" | "loading" | "ready" | "error">("idle");
  const [job, setJob] = React.useState<ExportJob | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [copied, setCopied] = React.useState(false);

  async function onExport() {
    setOpen(true);
    setStatus("loading");
    setError(null);
    setJob(null);
    setCopied(false);
    try {
      const res = await fetch("/api/figma-export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conceptId }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error?.message || "Could not create the Figma export.");
      }
      setJob(data as ExportJob);
      setStatus("ready");
    } catch (err) {
      setStatus("error");
      setError(err instanceof Error ? err.message : "Could not create the Figma export.");
    }
  }

  async function copyToken() {
    if (!job) return;
    const text = `App URL: ${job.appOrigin}\nExport token: ${job.exportToken}`;
    await navigator.clipboard.writeText(text);
    setCopied(true);
  }

  const expires = job?.expiresAt ? new Date(job.expiresAt).toLocaleTimeString() : null;

  return (
    <>
      <Tooltip
        title={
          disabled
            ? "Export is available when this design has HTML"
            : "Export this design to Figma as editable layers"
        }
      >
        <span>
          <Button
            size="small"
            variant="outlined"
            type="button"
            disabled={disabled || status === "loading"}
            onClick={() => void onExport()}
            aria-label="Export to Figma"
          >
            Export to Figma
          </Button>
        </span>
      </Tooltip>

      <Dialog open={open} onClose={() => setOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle>Export to Figma</DialogTitle>
        <DialogContent>
          {status === "loading" ? (
            <Stack direction="row" spacing={1} alignItems="center" sx={{ py: 2 }}>
              <CircularProgress size={18} />
              <Typography variant="body2">Creating a short-lived export…</Typography>
            </Stack>
          ) : null}
          {status === "error" && error ? <Alert severity="error">{error}</Alert> : null}
          {status === "ready" && job ? (
            <Stack spacing={1.5} sx={{ pt: 0.5 }}>
              <Typography variant="body2">
                {job.projectName} · {job.pages.map((page) => page.name).join(", ")}
              </Typography>
              {job.delivered ? (
                <Alert severity="success">
                  AI Website Importer is open in Figma. The design is importing there now.
                </Alert>
              ) : (
                <Alert severity="info">
                  {job.deliveryError ||
                    "Open AI Website Importer in Figma and leave it open, then click Export to Figma again."}
                </Alert>
              )}
              <TextField
                label="App URL"
                value={job.appOrigin}
                size="small"
                fullWidth
                slotProps={{ htmlInput: { readOnly: true } }}
              />
              <TextField
                label="Export token"
                value={job.exportToken}
                size="small"
                fullWidth
                multiline
                minRows={2}
                slotProps={{ htmlInput: { readOnly: true } }}
                helperText={expires ? `Expires at ${expires}` : undefined}
              />
              {job.warnings?.length ? (
                <Alert severity="warning">{job.warnings.join(" ")}</Alert>
              ) : null}
              <Stack component="ol" spacing={0.5} sx={{ m: 0, pl: 2.25 }}>
                {job.instructions.map((step) => (
                  <Typography key={step} component="li" variant="body2">
                    {step}
                  </Typography>
                ))}
              </Stack>
            </Stack>
          ) : null}
        </DialogContent>
        <DialogActions>
          {status === "ready" ? (
            <Button type="button" onClick={() => void copyToken()}>
              {copied ? "Copied" : "Copy URL and token"}
            </Button>
          ) : null}
          <Button type="button" onClick={() => setOpen(false)}>
            Close
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
