"use client";

import * as React from "react";
import {
  Alert,
  Button,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import {
  EmptyState,
  ErrorState,
  PageHeader,
  SectionCard,
  StatusChip,
} from "@/components/ui";

type VersionRow = {
  id: string;
  version_number: number;
  content_hash: string;
  created_at: string;
  website_id: string;
};

type ApprovalRow = {
  id: string;
  website_version_id: string;
  content_hash: string;
  status: string;
  comment: string | null;
  created_at: string;
};

export function PortalApprovalsView() {
  const [versions, setVersions] = React.useState<VersionRow[]>([]);
  const [approvals, setApprovals] = React.useState<ApprovalRow[]>([]);
  const [versionId, setVersionId] = React.useState("");
  const [comment, setComment] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    const [vRes, aRes] = await Promise.all([
      fetch("/api/v1/portal/versions"),
      fetch("/api/v1/portal/approvals"),
    ]);
    const vBody = await vRes.json();
    const aBody = await aRes.json();
    if (!vRes.ok) throw new Error(vBody?.error?.message ?? "Failed");
    if (!aRes.ok) throw new Error(aBody?.error?.message ?? "Failed");
    setVersions(vBody.items ?? []);
    setApprovals(aBody.items ?? []);
  }, []);

  React.useEffect(() => {
    void load().catch((e) => setError(e instanceof Error ? e.message : "Failed"));
  }, [load]);

  const selected = versions.find((v) => v.id === versionId);

  const decide = async (decision: "approved" | "rejected") => {
    if (!selected) return;
    setError(null);
    try {
      const res = await fetch("/api/v1/portal/approvals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          websiteVersionId: selected.id,
          contentHash: selected.content_hash,
          decision,
          comment: comment || null,
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message ?? "Failed");
      setNotice(body.notice ?? `Version ${decision}.`);
      setComment("");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed");
    }
  };

  return (
    <Stack spacing={3}>
      <PageHeader
        title="Approvals"
        description="Approve or reject a specific website version. Decisions bind the exact version ID and content hash. Agency retains final publishing authority."
      />
      {error ? (
        <ErrorState title="Approvals error" description={error} onRetry={() => void load()} />
      ) : null}
      {notice ? (
        <Alert severity="success" onClose={() => setNotice(null)}>
          {notice}
        </Alert>
      ) : null}

      <SectionCard title="Decide on a version">
        <Stack spacing={2}>
          <FormControl fullWidth size="small">
            <InputLabel id="ver">Version</InputLabel>
            <Select
              labelId="ver"
              label="Version"
              value={versionId}
              onChange={(e) => setVersionId(String(e.target.value))}
            >
              {versions.map((v) => (
                <MenuItem key={v.id} value={v.id}>
                  v{v.version_number} · {v.content_hash.slice(0, 12)}…
                </MenuItem>
              ))}
            </Select>
          </FormControl>
          {selected ? (
            <Typography variant="caption" color="text.secondary">
              Bound hash: {selected.content_hash}
            </Typography>
          ) : null}
          <TextField
            label="Comment"
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            fullWidth
            multiline
            minRows={2}
          />
          <Stack direction="row" spacing={1}>
            <Button
              variant="contained"
              disabled={!selected}
              onClick={() => void decide("approved")}
            >
              Approve
            </Button>
            <Button
              color="error"
              variant="outlined"
              disabled={!selected}
              onClick={() => void decide("rejected")}
            >
              Reject
            </Button>
          </Stack>
        </Stack>
      </SectionCard>

      <SectionCard title="Your decisions">
        {!approvals.length ? (
          <EmptyState title="No decisions yet" description="Approvals and rejections appear here." />
        ) : (
          <Stack spacing={1}>
            {approvals.map((a) => (
              <Stack
                key={a.id}
                direction="row"
                spacing={1}
                alignItems="center"
                sx={{ py: 1, borderBottom: 1, borderColor: "divider" }}
              >
                <StatusChip status={a.status} />
                <Typography variant="body2" sx={{ flex: 1 }}>
                  {a.content_hash.slice(0, 16)}… {a.comment ? `· ${a.comment}` : ""}
                </Typography>
              </Stack>
            ))}
          </Stack>
        )}
      </SectionCard>
    </Stack>
  );
}
