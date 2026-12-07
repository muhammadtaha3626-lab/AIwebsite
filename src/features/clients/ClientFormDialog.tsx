"use client";

import * as React from "react";
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  TextField,
} from "@mui/material";

type ClientFormDialogProps = {
  open: boolean;
  title: string;
  initialEmail?: string;
  initialDisplayName?: string;
  submitLabel: string;
  onClose: () => void;
  onSubmit: (values: {
    email: string;
    displayName: string;
  }) => Promise<void>;
};

export function ClientFormDialog({
  open,
  title,
  initialEmail = "",
  initialDisplayName = "",
  submitLabel,
  onClose,
  onSubmit,
}: ClientFormDialogProps) {
  const [email, setEmail] = React.useState(initialEmail);
  const [displayName, setDisplayName] = React.useState(initialDisplayName);
  const [error, setError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);

  React.useEffect(() => {
    if (open) {
      setEmail(initialEmail);
      setDisplayName(initialDisplayName);
      setError(null);
      setPending(false);
    }
  }, [open, initialEmail, initialDisplayName]);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      await onSubmit({ email: email.trim(), displayName: displayName.trim() });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Request failed");
      setPending(false);
    }
  }

  return (
    <Dialog open={open} onClose={pending ? undefined : onClose} fullWidth maxWidth="sm">
      <form onSubmit={handleSubmit}>
        <DialogTitle>{title}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            {error ? <Alert severity="error">{error}</Alert> : null}
            <TextField
              label="Email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              helperText="Normalised to lowercase; duplicates are rejected."
              autoFocus
            />
            <TextField
              label="Display name"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button type="submit" variant="contained" disabled={pending}>
            {submitLabel}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
