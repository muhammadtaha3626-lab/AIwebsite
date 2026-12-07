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
  Typography,
} from "@mui/material";
import {
  EmptyState,
  ErrorState,
  PageHeader,
  SectionCard,
  StatusChip,
} from "@/components/ui";
import { PORTAL_ASSET_KINDS } from "@/lib/portal/uploadPolicy";

type AssetRow = {
  id: string;
  purpose: string;
  file_name: string;
  upload_status: string;
  scan_status: string;
  created_at: string;
};

export function PortalAssetsView() {
  const [items, setItems] = React.useState<AssetRow[]>([]);
  const [kind, setKind] = React.useState("logo");
  const [file, setFile] = React.useState<File | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  const load = React.useCallback(async () => {
    const res = await fetch("/api/v1/portal/assets");
    const body = await res.json();
    if (!res.ok) throw new Error(body?.error?.message ?? "Failed");
    setItems(body.items ?? []);
  }, []);

  React.useEffect(() => {
    void load().catch((e) => setError(e instanceof Error ? e.message : "Failed"));
  }, [load]);

  const upload = async () => {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/v1/portal/assets?kind=${encodeURIComponent(kind)}&fileName=${encodeURIComponent(file.name)}`,
        {
          method: "POST",
          headers: {
            "Content-Type": file.type || "application/octet-stream",
            "x-aiwp-asset-kind": kind,
            "x-aiwp-file-name": file.name,
            "x-aiwp-mime-type": file.type || "application/octet-stream",
          },
          body: file,
        },
      );
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message ?? "Upload failed");
      setNotice(
        body.status === "not_configured"
          ? "Upload recorded. Drive/n8n is not_configured — file stored as pending."
          : "Upload accepted. Coordinated via n8n to your private Drive folder.",
      );
      setFile(null);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Stack spacing={3}>
      <PageHeader
        title="Brand assets"
        description="Upload logos, images, videos, and brand guidelines. Files are tied to your organisation ID and stored via n8n — Drive credentials are never exposed."
      />
      {error ? (
        <ErrorState title="Assets error" description={error} onRetry={() => void load()} />
      ) : null}
      {notice ? (
        <Alert severity="success" onClose={() => setNotice(null)}>
          {notice}
        </Alert>
      ) : null}

      <SectionCard title="Upload">
        <Stack spacing={2} direction={{ xs: "column", sm: "row" }} alignItems="center">
          <FormControl size="small" sx={{ minWidth: 200 }}>
            <InputLabel id="asset-kind">Type</InputLabel>
            <Select
              labelId="asset-kind"
              label="Type"
              value={kind}
              onChange={(e) => setKind(String(e.target.value))}
            >
              {PORTAL_ASSET_KINDS.map((k) => (
                <MenuItem key={k} value={k}>
                  {k.replaceAll("_", " ")}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
          <Button variant="outlined" component="label">
            Choose file
            <input
              hidden
              type="file"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
          </Button>
          <Typography variant="body2" sx={{ flex: 1 }}>
            {file?.name ?? "No file selected"}
          </Typography>
          <Button variant="contained" disabled={!file || busy} onClick={() => void upload()}>
            Upload
          </Button>
        </Stack>
      </SectionCard>

      <SectionCard title="Your uploads">
        {!items.length ? (
          <EmptyState title="No assets yet" description="Uploads appear here." />
        ) : (
          <Stack spacing={1}>
            {items.map((a) => (
              <Stack
                key={a.id}
                direction="row"
                spacing={1}
                alignItems="center"
                sx={{ py: 1, borderBottom: 1, borderColor: "divider" }}
              >
                <Typography variant="body2" sx={{ flex: 1 }}>
                  {a.file_name}
                </Typography>
                <StatusChip status={a.purpose} />
                <StatusChip status={a.upload_status} />
              </Stack>
            ))}
          </Stack>
        )}
      </SectionCard>
    </Stack>
  );
}
