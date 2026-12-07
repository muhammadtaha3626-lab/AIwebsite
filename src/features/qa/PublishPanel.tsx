"use client";

import * as React from "react";
import {
  Alert,
  Button,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { PageHeader, SectionCard } from "@/components/ui";

/** Compact agency publish controls used from Approvals/QA flows. */
export function PublishPanel() {
  const [versionId, setVersionId] = React.useState("");
  const [contentHash, setContentHash] = React.useState("");
  const [notice, setNotice] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const authorise = async () => {
    setError(null);
    try {
      const res = await fetch(`/api/v1/versions/${versionId}/approvals`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scope: "agency_publish", contentHash }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message ?? "Authorisation failed");
      setNotice("Agency publishing authorisation recorded.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed");
    }
  };

  const markReady = async () => {
    setError(null);
    try {
      const res = await fetch(`/api/v1/versions/${versionId}/lifecycle`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "ready_to_publish" }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message ?? "Failed");
      setNotice("Lifecycle set to ready_to_publish.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed");
    }
  };

  const publish = async () => {
    setError(null);
    try {
      const res = await fetch(`/api/v1/versions/${versionId}/publish`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          environment: "production",
          contentHash,
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message ?? "Publish denied");
      setNotice(body.notice ?? "Publish queued.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed");
    }
  };

  return (
    <Stack spacing={3}>
      <PageHeader
        title="Publishing"
        description="Unapproved or modified versions cannot be published. Gates: agency user, client+website ownership, approved version ID, matching content hash, passed QA, client approval, agency authorisation, pre-publish backup."
      />
      {error ? <Alert severity="error">{error}</Alert> : null}
      {notice ? <Alert severity="success">{notice}</Alert> : null}
      <SectionCard title="Publish gates">
        <Stack spacing={2}>
          <TextField
            label="Version ID"
            size="small"
            value={versionId}
            onChange={(e) => setVersionId(e.target.value)}
            fullWidth
          />
          <TextField
            label="Content hash"
            size="small"
            value={contentHash}
            onChange={(e) => setContentHash(e.target.value)}
            fullWidth
          />
          <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
            <Button variant="outlined" onClick={() => void authorise()}>
              Agency authorise
            </Button>
            <Button variant="outlined" onClick={() => void markReady()}>
              Mark ready
            </Button>
            <Button variant="contained" onClick={() => void publish()}>
              Publish
            </Button>
          </Stack>
          <Typography variant="caption" color="text.secondary">
            Failed publishes retain rollback procedures via pre_publish backups.
          </Typography>
        </Stack>
      </SectionCard>
    </Stack>
  );
}
