"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { GridColDef, GridPaginationModel } from "@mui/x-data-grid";
import {
  Alert,
  Button,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  Stack,
} from "@mui/material";
import {
  ConfirmDialog,
  DataTable,
  ErrorState,
  PageHeader,
  SearchInput,
  SectionCard,
  StatusChip,
} from "@/components/ui";
import { ClientFormDialog } from "./ClientFormDialog";
import {
  archiveClient,
  createClient,
  fetchClients,
  updateClient,
} from "./api";
import type { ClientRecord } from "./types";

export function ClientListView() {
  const router = useRouter();
  const [query, setQuery] = React.useState("");
  const [status, setStatus] = React.useState("");
  const [rows, setRows] = React.useState<ClientRecord[]>([]);
  const [total, setTotal] = React.useState(0);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [pagination, setPagination] = React.useState<GridPaginationModel>({
    page: 0,
    pageSize: 10,
  });
  const [createOpen, setCreateOpen] = React.useState(false);
  const [editRow, setEditRow] = React.useState<ClientRecord | null>(null);
  const [archiveRow, setArchiveRow] = React.useState<ClientRecord | null>(null);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await fetchClients({
        q: query,
        status,
        page: pagination.page + 1,
        pageSize: pagination.pageSize,
      });
      setRows(result.items);
      setTotal(result.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load clients");
    } finally {
      setLoading(false);
    }
  }, [query, status, pagination.page, pagination.pageSize]);

  React.useEffect(() => {
    const handle = window.setTimeout(() => {
      void load();
    }, 250);
    return () => window.clearTimeout(handle);
  }, [load]);

  const columns: GridColDef[] = [
    {
      field: "display_name",
      headerName: "Display name",
      flex: 1,
      minWidth: 160,
      valueGetter: (_value, row) => row.display_name || "—",
    },
    { field: "email", headerName: "Email", flex: 1, minWidth: 200 },
    {
      field: "project_count",
      headerName: "Projects",
      width: 110,
      valueGetter: (_value, row) => row.project_count ?? 0,
    },
    {
      field: "status",
      headerName: "Status",
      width: 120,
      renderCell: (params) => <StatusChip status={String(params.value)} />,
    },
    {
      field: "provisioning_status",
      headerName: "Provisioning",
      width: 150,
      renderCell: (params) => (
        <StatusChip status={String(params.value)} label={String(params.value)} />
      ),
    },
    {
      field: "actions",
      headerName: "Actions",
      width: 260,
      sortable: false,
      renderCell: (params) => {
        const row = params.row as ClientRecord;
        return (
          <Stack direction="row" spacing={1}>
            <Button
              size="small"
              component={Link}
              href={`/clients/${row.id}`}
            >
              Open
            </Button>
            <Button size="small" onClick={() => setEditRow(row)}>
              Edit
            </Button>
            <Button
              size="small"
              color="warning"
              disabled={row.status === "archived"}
              onClick={() => setArchiveRow(row)}
            >
              Archive
            </Button>
          </Stack>
        );
      },
    },
  ];

  return (
    <>
      <PageHeader
        title="Clients"
        description="Create and manage clients with permanent UUIDs, email history, and provisioning status."
        actions={
          <Button variant="contained" onClick={() => setCreateOpen(true)}>
            Create client
          </Button>
        }
      />

      {notice ? (
        <Alert severity="info" sx={{ mb: 2 }} onClose={() => setNotice(null)}>
          {notice}
        </Alert>
      ) : null}
      {error ? (
        <ErrorState title="Could not load clients" description={error} onRetry={() => void load()} />
      ) : null}

      <SectionCard
        title="Client directory"
        subheader={`${total} total`}
        action={
          <Stack
            direction={{ xs: "column", sm: "row" }}
            spacing={1}
            sx={{ minWidth: { xs: "100%", sm: 420 } }}
          >
            <SearchInput
              value={query}
              onChange={(value) => {
                setQuery(value);
                setPagination((prev) => ({ ...prev, page: 0 }));
              }}
              placeholder="Search email or name"
              label="Search clients"
            />
            <FormControl size="small" sx={{ minWidth: 140 }}>
              <InputLabel id="client-status-filter">Status</InputLabel>
              <Select
                labelId="client-status-filter"
                label="Status"
                value={status}
                onChange={(e) => {
                  setStatus(String(e.target.value));
                  setPagination((prev) => ({ ...prev, page: 0 }));
                }}
              >
                <MenuItem value="">All</MenuItem>
                <MenuItem value="active">Active</MenuItem>
                <MenuItem value="pending">Pending</MenuItem>
                <MenuItem value="archived">Archived</MenuItem>
              </Select>
            </FormControl>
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
          onRowDoubleClick={(id) => router.push(`/clients/${id}`)}
        />
      </SectionCard>

      <ClientFormDialog
        open={createOpen}
        title="Create client"
        submitLabel="Create"
        onClose={() => setCreateOpen(false)}
        onSubmit={async (values) => {
          const result = await createClient({
            email: values.email,
            displayName: values.displayName || undefined,
          });
          setNotice(
            `Client created. Provisioning: ${result.provisioningStatus}${
              result.provisioning.workflowRunId
                ? ` (run ${result.provisioning.workflowRunId})`
                : ""
            }`,
          );
          await load();
        }}
      />

      <ClientFormDialog
        open={Boolean(editRow)}
        title="Edit client"
        submitLabel="Save"
        initialEmail={editRow?.email ?? ""}
        initialDisplayName={editRow?.display_name ?? ""}
        onClose={() => setEditRow(null)}
        onSubmit={async (values) => {
          if (!editRow) return;
          await updateClient(editRow.id, {
            email: values.email,
            displayName: values.displayName || null,
          });
          setNotice("Client updated. UUID and relationships preserved.");
          await load();
        }}
      />

      <ConfirmDialog
        open={Boolean(archiveRow)}
        title="Archive client"
        description={
          archiveRow
            ? `Archive ${archiveRow.email}? The permanent UUID and related records are preserved.`
            : ""
        }
        confirmLabel="Archive"
        onClose={() => setArchiveRow(null)}
        onConfirm={() => {
          if (!archiveRow) return;
          void archiveClient(archiveRow.id)
            .then(async () => {
              setArchiveRow(null);
              setNotice("Client archived.");
              await load();
            })
            .catch((err: unknown) => {
              setError(err instanceof Error ? err.message : "Archive failed");
              setArchiveRow(null);
            });
        }}
      />
    </>
  );
}
