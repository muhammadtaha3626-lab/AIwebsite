"use client";

import * as React from "react";
import type { GridColDef, GridPaginationModel } from "@mui/x-data-grid";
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
  DataTable,
  ErrorState,
  FileUpload,
  PageHeader,
  SearchInput,
  SectionCard,
  StatusChip,
} from "@/components/ui";
import { DRIVE_FOLDER_KEYS } from "@/lib/drive/constants";

type ClientOption = { id: string; email: string; display_name: string | null };
type FileRow = {
  id: string;
  file_name: string;
  folder_key: string | null;
  upload_status: string;
  scan_status: string;
  size_bytes: number | null;
  drive_file_id: string | null;
  version_ref: string | null;
  created_at: string;
};
type DriveMap = {
  provision_status: string;
  parent_folder_id: string | null;
  folders: Record<string, string>;
} | null;

export function FilesManagerView() {
  const [clients, setClients] = React.useState<ClientOption[]>([]);
  const [clientId, setClientId] = React.useState("");
  const [drive, setDrive] = React.useState<DriveMap>(null);
  const [rows, setRows] = React.useState<FileRow[]>([]);
  const [total, setTotal] = React.useState(0);
  const [query, setQuery] = React.useState("");
  const [folderKey, setFolderKey] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [pagination, setPagination] = React.useState<GridPaginationModel>({
    page: 0,
    pageSize: 10,
  });

  React.useEffect(() => {
    void fetch("/api/v1/clients?page=1&pageSize=100", { credentials: "same-origin" })
      .then(async (res) => {
        const body = await res.json();
        if (!res.ok) throw new Error(body.error?.message ?? "Failed to load clients");
        setClients(
          (body.items as Array<ClientOption & { email: string }>).map((c) => ({
            id: c.id,
            email: c.email,
            display_name: c.display_name,
          })),
        );
      })
      .catch((err: unknown) =>
        setError(err instanceof Error ? err.message : "Failed to load clients"),
      );
  }, []);

  const loadDriveAndFiles = React.useCallback(async () => {
    if (!clientId) return;
    setLoading(true);
    setError(null);
    try {
      const [driveRes, filesRes] = await Promise.all([
        fetch(`/api/v1/clients/${clientId}/drive`, { credentials: "same-origin" }),
        fetch(
          `/api/v1/clients/${clientId}/files?` +
            new URLSearchParams({
              q: query,
              ...(folderKey ? { folderKey } : {}),
              page: String(pagination.page + 1),
              pageSize: String(pagination.pageSize),
            }),
          { credentials: "same-origin" },
        ),
      ]);
      const driveBody = await driveRes.json();
      const filesBody = await filesRes.json();
      if (!driveRes.ok) throw new Error(driveBody.error?.message ?? "Drive lookup failed");
      if (!filesRes.ok) throw new Error(filesBody.error?.message ?? "File list failed");
      setDrive(driveBody.drive);
      setRows(filesBody.items ?? []);
      setTotal(filesBody.total ?? 0);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Load failed");
    } finally {
      setLoading(false);
    }
  }, [clientId, query, folderKey, pagination.page, pagination.pageSize]);

  React.useEffect(() => {
    if (!clientId) return;
    const t = window.setTimeout(() => void loadDriveAndFiles(), 200);
    return () => window.clearTimeout(t);
  }, [clientId, loadDriveAndFiles]);

  async function ensureFolders() {
    if (!clientId) return;
    const res = await fetch(`/api/v1/clients/${clientId}/drive/ensure`, {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    const body = await res.json();
    if (!res.ok) {
      setError(body.error?.message ?? "Ensure failed");
      return;
    }
    setNotice(`Provision status: ${body.status}`);
    await loadDriveAndFiles();
  }

  async function reconcileFolders() {
    if (!clientId) return;
    const res = await fetch(`/api/v1/clients/${clientId}/drive/reconcile`, {
      method: "POST",
      credentials: "same-origin",
    });
    const body = await res.json();
    if (!res.ok) {
      setError(body.error?.message ?? "Reconcile failed");
      return;
    }
    setNotice("Reconciliation accepted.");
    await loadDriveAndFiles();
  }

  async function uploadFiles(fileList: FileList | null) {
    if (!clientId || !fileList?.length) return;
    const file = fileList[0];
    const res = await fetch(
      `/api/v1/clients/${clientId}/files/upload?fileName=${encodeURIComponent(file.name)}&folderKey=${folderKey || "client_profile"}`,
      {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "content-type": file.type || "application/octet-stream",
          "x-aiwp-file-name": file.name,
          "x-aiwp-folder-key": folderKey || "client_profile",
          "x-aiwp-mime-type": file.type || "application/octet-stream",
        },
        body: file,
      },
    );
    const body = await res.json();
    if (!res.ok) {
      setError(body.error?.message ?? "Upload failed");
      return;
    }
    setNotice(`Upload ${body.status} for ${file.name}`);
    await loadDriveAndFiles();
  }

  async function downloadFile(file: FileRow) {
    const grantRes = await fetch(`/api/v1/files/${file.id}/download-grant`, {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ clientId }),
    });
    const grant = await grantRes.json();
    if (!grantRes.ok) {
      setError(grant.error?.message ?? "Download grant failed");
      return;
    }
    window.location.href = grant.downloadPath;
  }

  const columns: GridColDef[] = [
    { field: "file_name", headerName: "Name", flex: 1, minWidth: 180 },
    { field: "folder_key", headerName: "Folder", width: 160 },
    {
      field: "upload_status",
      headerName: "Upload",
      width: 130,
      renderCell: (p) => <StatusChip status={String(p.value)} />,
    },
    {
      field: "scan_status",
      headerName: "Scan",
      width: 120,
      renderCell: (p) => <StatusChip status={String(p.value)} />,
    },
    {
      field: "version_ref",
      headerName: "Version ref",
      width: 140,
      valueGetter: (_v, row) => row.version_ref || "—",
    },
    {
      field: "actions",
      headerName: "Actions",
      width: 140,
      sortable: false,
      renderCell: (params) => {
        const row = params.row as FileRow;
        return (
          <Button
            size="small"
            disabled={row.upload_status !== "ready"}
            onClick={() => void downloadFile(row)}
          >
            Download
          </Button>
        );
      },
    },
  ];

  return (
    <>
      <PageHeader
        title="Files"
        description="Agency Google Drive file management. Folders identified by ID + client UUID appProperties — not by name."
        actions={
          <Stack direction="row" spacing={1}>
            <Button variant="outlined" disabled={!clientId} onClick={() => void ensureFolders()}>
              Ensure folders
            </Button>
            <Button variant="outlined" disabled={!clientId} onClick={() => void reconcileFolders()}>
              Reconcile
            </Button>
          </Stack>
        }
      />

      {notice ? (
        <Alert severity="info" sx={{ mb: 2 }} onClose={() => setNotice(null)}>
          {notice}
        </Alert>
      ) : null}
      {error ? (
        <ErrorState title="Files error" description={error} onRetry={() => void loadDriveAndFiles()} />
      ) : null}

      <Stack spacing={2}>
        <SectionCard title="Client scope" subheader="Select a client to manage Drive folders and files">
          <FormControl fullWidth size="small" sx={{ maxWidth: 420 }}>
            <InputLabel id="files-client">Client</InputLabel>
            <Select
              labelId="files-client"
              label="Client"
              value={clientId}
              onChange={(e) => {
                setClientId(String(e.target.value));
                setPagination((p) => ({ ...p, page: 0 }));
              }}
            >
              {clients.map((c) => (
                <MenuItem key={c.id} value={c.id}>
                  {c.display_name || c.email}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
          {clientId ? (
            <Stack spacing={0.5} sx={{ mt: 2 }}>
              <Typography variant="body2">
                Provisioning:{" "}
                <StatusChip
                  status={drive?.provision_status ?? "not_configured"}
                  label={drive?.provision_status ?? "not_configured"}
                />
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Parent folder ID: {drive?.parent_folder_id ?? "—"}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                Subfolders mapped: {Object.keys(drive?.folders ?? {}).length} /{" "}
                {DRIVE_FOLDER_KEYS.length}
              </Typography>
            </Stack>
          ) : null}
        </SectionCard>

        <SectionCard
          title="Upload"
          subheader="Streams to n8n — large files are not buffered in Next.js"
        >
          <Stack spacing={2}>
            <FormControl size="small" sx={{ maxWidth: 280 }}>
              <InputLabel id="folder-key">Folder key</InputLabel>
              <Select
                labelId="folder-key"
                label="Folder key"
                value={folderKey}
                onChange={(e) => setFolderKey(String(e.target.value))}
              >
                <MenuItem value="">client_profile (default)</MenuItem>
                {DRIVE_FOLDER_KEYS.map((key) => (
                  <MenuItem key={key} value={key}>
                    {key}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <FileUpload
              disabled={!clientId}
              label="Upload to Drive"
              helperText={
                clientId
                  ? "File streams through Next.js to n8n Drive upload workflow."
                  : "Select a client first."
              }
              onSelect={(files) => void uploadFiles(files)}
            />
          </Stack>
        </SectionCard>

        <SectionCard
          title="Files"
          subheader={clientId ? `${total} files` : "Select a client"}
          action={
            <Stack direction={{ xs: "column", sm: "row" }} spacing={1} sx={{ minWidth: 320 }}>
              <SearchInput
                value={query}
                onChange={(v) => {
                  setQuery(v);
                  setPagination((p) => ({ ...p, page: 0 }));
                }}
                placeholder="Search file name"
                label="Search"
              />
            </Stack>
          }
        >
          <DataTable
            rows={rows}
            columns={columns}
            loading={loading}
            pageSize={pagination.pageSize}
            rowCount={total}
            paginationMode="server"
            paginationModel={pagination}
            onPaginationModelChange={setPagination}
          />
        </SectionCard>
      </Stack>
    </>
  );
}
