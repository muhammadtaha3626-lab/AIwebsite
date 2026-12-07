"use client";

import * as React from "react";
import type { GridColDef, GridPaginationModel } from "@mui/x-data-grid";
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import {
  ConfirmDialog,
  DataTable,
  EmptyState,
  ErrorState,
  PageHeader,
  SectionCard,
  StatusChip,
} from "@/components/ui";

type VersionRow = {
  id: string;
  project_id: string;
  version_number: number;
  status: string;
  analysis_status: string;
  created_at: string;
  change_summary?: {
    added?: string[];
    removed?: string[];
    changed?: string[];
  } | null;
  conflicts?: unknown;
  missing_information?: unknown;
};

type ClientOption = { id: string; email: string; display_name: string | null };
type ProjectOption = { id: string; name: string; client_id: string };

type ReviewBundle = {
  previous: VersionRow | null;
  proposed: VersionRow & {
    payload: Record<string, unknown>;
    edited_payload?: Record<string, unknown> | null;
    assumptions?: unknown;
    confirmed_facts?: unknown;
  };
  changes: {
    added: string[];
    removed: string[];
    changed: string[];
    conflicts: Array<{ id: string; description: string }>;
    missingInformation: string[];
    previousVersionId: string | null;
    previousVersionNumber: number | null;
  };
  conflicts: unknown;
  missingInformation: unknown;
  assumptions: unknown;
  confirmedFacts: unknown;
};

function asStringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((v) =>
    typeof v === "string"
      ? v
      : typeof v === "object" && v && "description" in v
        ? String((v as { description: unknown }).description)
        : JSON.stringify(v),
  );
}

export function RequirementsReviewView() {
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [clients, setClients] = React.useState<ClientOption[]>([]);
  const [projects, setProjects] = React.useState<ProjectOption[]>([]);
  const [clientId, setClientId] = React.useState("");
  const [projectId, setProjectId] = React.useState("");
  const [versions, setVersions] = React.useState<VersionRow[]>([]);
  const [pagination, setPagination] = React.useState<GridPaginationModel>({
    page: 0,
    pageSize: 10,
  });
  const [bundle, setBundle] = React.useState<ReviewBundle | null>(null);
  const [rejectOpen, setRejectOpen] = React.useState(false);
  const [rejectReason, setRejectReason] = React.useState("");
  const [approveOpen, setApproveOpen] = React.useState(false);
  const [editOpen, setEditOpen] = React.useState(false);
  const [editJson, setEditJson] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  const loadClients = React.useCallback(async () => {
    const res = await fetch("/api/v1/clients?pageSize=100");
    const body = await res.json();
    if (!res.ok) throw new Error(body.error?.message ?? "Clients failed");
    setClients(body.items ?? body.clients ?? []);
  }, []);

  const loadProjects = React.useCallback(async (cid: string) => {
    if (!cid) {
      setProjects([]);
      return;
    }
    const res = await fetch(`/api/v1/clients/${cid}/projects`);
    const body = await res.json();
    if (!res.ok) throw new Error(body.error?.message ?? "Projects failed");
    setProjects(body.items ?? body.projects ?? []);
  }, []);

  const loadVersions = React.useCallback(async () => {
    if (!projectId) {
      setVersions([]);
      return;
    }
    const res = await fetch(`/api/v1/projects/${projectId}/requirements`);
    const body = await res.json();
    if (!res.ok) throw new Error(body.error?.message ?? "Requirements failed");
    setVersions(body.items ?? []);
  }, [projectId]);

  const refresh = React.useCallback(async () => {
    setError(null);
    try {
      await loadClients();
      if (clientId) await loadProjects(clientId);
      await loadVersions();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load");
    }
  }, [clientId, loadClients, loadProjects, loadVersions]);

  React.useEffect(() => {
    void refresh();
  }, [refresh]);

  React.useEffect(() => {
    void loadProjects(clientId);
    setProjectId("");
    setBundle(null);
  }, [clientId, loadProjects]);

  React.useEffect(() => {
    void loadVersions();
    setBundle(null);
  }, [projectId, loadVersions]);

  const openReview = async (versionId: string) => {
    setError(null);
    const res = await fetch(`/api/v1/requirement-versions/${versionId}`);
    const body = await res.json();
    if (!res.ok) {
      setError(body.error?.message ?? "Failed to load review");
      return;
    }
    setBundle(body as ReviewBundle);
    setEditJson(
      JSON.stringify(
        (body as ReviewBundle).proposed.edited_payload ??
          (body as ReviewBundle).proposed.payload,
        null,
        2,
      ),
    );
  };

  const runApprove = async () => {
    if (!bundle) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/v1/requirement-versions/${bundle.proposed.id}/approve`,
        { method: "POST" },
      );
      const body = await res.json();
      if (!res.ok) throw new Error(body.error?.message ?? "Approve failed");
      setNotice(
        `Approved v${body.version?.version_number}. Prior approved version superseded (payload preserved).`,
      );
      setApproveOpen(false);
      setBundle(null);
      await loadVersions();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Approve failed");
    } finally {
      setBusy(false);
    }
  };

  const runReject = async () => {
    if (!bundle) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/v1/requirement-versions/${bundle.proposed.id}/reject`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ reason: rejectReason || null }),
        },
      );
      const body = await res.json();
      if (!res.ok) throw new Error(body.error?.message ?? "Reject failed");
      setNotice(`Rejected v${body.version?.version_number}.`);
      setRejectOpen(false);
      setRejectReason("");
      setBundle(null);
      await loadVersions();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Reject failed");
    } finally {
      setBusy(false);
    }
  };

  const runEdit = async () => {
    if (!bundle) return;
    setBusy(true);
    setError(null);
    try {
      const payload = JSON.parse(editJson) as unknown;
      const res = await fetch(
        `/api/v1/requirement-versions/${bundle.proposed.id}/edit`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ payload }),
        },
      );
      const body = await res.json();
      if (!res.ok) throw new Error(body.error?.message ?? "Edit failed");
      setNotice(`Edited v${body.version?.version_number} — still pending review.`);
      setEditOpen(false);
      await openReview(bundle.proposed.id);
      await loadVersions();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Edit failed");
    } finally {
      setBusy(false);
    }
  };

  const columns: GridColDef[] = [
    { field: "version_number", headerName: "Version", width: 100 },
    {
      field: "status",
      headerName: "Status",
      width: 140,
      renderCell: (params) => <StatusChip status={String(params.value)} />,
    },
    {
      field: "analysis_status",
      headerName: "Analysis",
      width: 120,
      renderCell: (params) => <StatusChip status={String(params.value)} />,
    },
    {
      field: "created_at",
      headerName: "Created",
      flex: 1,
      minWidth: 160,
      valueGetter: (_v, row) =>
        row.created_at ? new Date(row.created_at).toLocaleString() : "",
    },
    {
      field: "actions",
      headerName: "",
      width: 120,
      sortable: false,
      renderCell: (params) => (
        <Button size="small" onClick={() => void openReview(String(params.id))}>
          Review
        </Button>
      ),
    },
  ];

  const pageRows = versions.slice(
    pagination.page * pagination.pageSize,
    pagination.page * pagination.pageSize + pagination.pageSize,
  );

  return (
    <Stack spacing={3}>
      <PageHeader
        title="Requirement review"
        description="Proposed AI extractions stay pending until agency approve, reject, or edit. Approved snapshots are never rewritten."
      />

      {error ? (
        <ErrorState title="Requirements error" description={error} onRetry={() => void refresh()} />
      ) : null}
      {notice ? (
        <Alert severity="success" onClose={() => setNotice(null)}>
          {notice}
        </Alert>
      ) : null}

      <SectionCard title="Project">
        <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
          <FormControl fullWidth size="small">
            <InputLabel id="req-client">Client</InputLabel>
            <Select
              labelId="req-client"
              label="Client"
              value={clientId}
              onChange={(e) => setClientId(String(e.target.value))}
            >
              {clients.map((c) => (
                <MenuItem key={c.id} value={c.id}>
                  {c.display_name || c.email}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
          <FormControl fullWidth size="small">
            <InputLabel id="req-project">Project</InputLabel>
            <Select
              labelId="req-project"
              label="Project"
              value={projectId}
              onChange={(e) => setProjectId(String(e.target.value))}
              disabled={!clientId}
            >
              {projects.map((p) => (
                <MenuItem key={p.id} value={p.id}>
                  {p.name}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        </Stack>
      </SectionCard>

      <SectionCard title="Requirement versions">
        {!projectId ? (
          <EmptyState
            title="Select a project"
            description="Choose client and project to list versioned requirements."
          />
        ) : (
          <DataTable
            rows={pageRows}
            columns={columns}
            rowCount={versions.length}
            paginationMode="server"
            paginationModel={pagination}
            onPaginationModelChange={setPagination}
          />
        )}
      </SectionCard>

      {bundle ? (
        <Stack spacing={2}>
          <SectionCard title={`Review v${bundle.proposed.version_number}`}>
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
              <StatusChip status={bundle.proposed.status} />
              <StatusChip status={bundle.proposed.analysis_status} />
              {(bundle.proposed.status === "pending_review" ||
                bundle.proposed.status === "draft") && (
                <>
                  <Button
                    variant="contained"
                    onClick={() => setApproveOpen(true)}
                    disabled={busy}
                  >
                    Approve
                  </Button>
                  <Button
                    variant="outlined"
                    color="warning"
                    onClick={() => setRejectOpen(true)}
                    disabled={busy}
                  >
                    Reject
                  </Button>
                  <Button
                    variant="outlined"
                    onClick={() => setEditOpen(true)}
                    disabled={busy}
                  >
                    Edit
                  </Button>
                </>
              )}
            </Stack>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
              Transcript content is untrusted. Confirmed facts and AI assumptions are listed separately.
            </Typography>
          </SectionCard>

          <Stack direction={{ xs: "column", md: "row" }} spacing={2}>
            <Box flex={1}>
              <SectionCard title="Previous (approved)">
                {!bundle.previous ? (
                  <EmptyState
                    title="No approved baseline"
                    description="This is the first proposal for the project."
                  />
                ) : (
                  <Stack spacing={1}>
                    <Typography variant="subtitle2">
                      v{bundle.previous.version_number} · {bundle.previous.status}
                    </Typography>
                    <Box
                      component="pre"
                      sx={{
                        m: 0,
                        p: 1.5,
                        bgcolor: "action.hover",
                        borderRadius: 1,
                        overflow: "auto",
                        maxHeight: 320,
                        fontSize: 12,
                      }}
                    >
                      {JSON.stringify(
                        (bundle.previous as { payload?: unknown }).payload ?? {},
                        null,
                        2,
                      )}
                    </Box>
                  </Stack>
                )}
              </SectionCard>
            </Box>
            <Box flex={1}>
              <SectionCard title="Proposed changes">
                <Stack spacing={1}>
                  <Typography variant="body2">
                    Added: {(bundle.changes.added ?? []).join("; ") || "—"}
                  </Typography>
                  <Typography variant="body2">
                    Removed: {(bundle.changes.removed ?? []).join("; ") || "—"}
                  </Typography>
                  <Typography variant="body2">
                    Changed: {(bundle.changes.changed ?? []).join("; ") || "—"}
                  </Typography>
                  <Box
                    component="pre"
                    sx={{
                      m: 0,
                      p: 1.5,
                      bgcolor: "action.hover",
                      borderRadius: 1,
                      overflow: "auto",
                      maxHeight: 280,
                      fontSize: 12,
                    }}
                  >
                    {JSON.stringify(
                      bundle.proposed.edited_payload ?? bundle.proposed.payload,
                      null,
                      2,
                    )}
                  </Box>
                </Stack>
              </SectionCard>
            </Box>
          </Stack>

          <Stack direction={{ xs: "column", md: "row" }} spacing={2}>
            <Box flex={1}>
              <SectionCard title="Conflicts">
                {asStringList(bundle.conflicts).length === 0 &&
                (bundle.changes.conflicts ?? []).length === 0 ? (
                  <Typography variant="body2" color="text.secondary">
                    None detected.
                  </Typography>
                ) : (
                  <Stack spacing={0.5}>
                    {asStringList(bundle.conflicts).map((c) => (
                      <Typography key={c} variant="body2">
                        {c}
                      </Typography>
                    ))}
                    {(bundle.changes.conflicts ?? []).map((c) => (
                      <Typography key={c.id} variant="body2">
                        {c.description}
                      </Typography>
                    ))}
                  </Stack>
                )}
              </SectionCard>
            </Box>
            <Box flex={1}>
              <SectionCard title="Missing information">
                {asStringList(bundle.missingInformation).length === 0 ? (
                  <Typography variant="body2" color="text.secondary">
                    None listed.
                  </Typography>
                ) : (
                  <Stack spacing={0.5}>
                    {asStringList(bundle.missingInformation).map((m) => (
                      <Typography key={m} variant="body2">
                        {m}
                      </Typography>
                    ))}
                  </Stack>
                )}
              </SectionCard>
            </Box>
          </Stack>

          <Stack direction={{ xs: "column", md: "row" }} spacing={2}>
            <Box flex={1}>
              <SectionCard title="Confirmed facts">
                <Box
                  component="pre"
                  sx={{
                    m: 0,
                    p: 1.5,
                    bgcolor: "action.hover",
                    borderRadius: 1,
                    overflow: "auto",
                    maxHeight: 200,
                    fontSize: 12,
                  }}
                >
                  {JSON.stringify(bundle.confirmedFacts ?? [], null, 2)}
                </Box>
              </SectionCard>
            </Box>
            <Box flex={1}>
              <SectionCard title="AI assumptions">
                <Box
                  component="pre"
                  sx={{
                    m: 0,
                    p: 1.5,
                    bgcolor: "action.hover",
                    borderRadius: 1,
                    overflow: "auto",
                    maxHeight: 200,
                    fontSize: 12,
                  }}
                >
                  {JSON.stringify(bundle.assumptions ?? [], null, 2)}
                </Box>
              </SectionCard>
            </Box>
          </Stack>
        </Stack>
      ) : null}

      <ConfirmDialog
        open={approveOpen}
        title="Approve requirements?"
        description="Prior approved version will be superseded. Its payload is preserved and never rewritten. This proposal becomes the new approved baseline."
        confirmLabel="Approve"
        onConfirm={() => void runApprove()}
        onClose={() => setApproveOpen(false)}
      />

      <Dialog open={rejectOpen} onClose={() => setRejectOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle>Reject proposal</DialogTitle>
        <DialogContent>
          <TextField
            fullWidth
            multiline
            minRows={3}
            label="Reason"
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            sx={{ mt: 1 }}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setRejectOpen(false)}>Cancel</Button>
          <Button color="warning" variant="contained" onClick={() => void runReject()} disabled={busy}>
            Reject
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={editOpen} onClose={() => setEditOpen(false)} fullWidth maxWidth="md">
        <DialogTitle>Edit proposed requirements</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
            Must match schema 1.0.0. Remains pending_review after save — never auto-approved.
          </Typography>
          <TextField
            fullWidth
            multiline
            minRows={16}
            value={editJson}
            onChange={(e) => setEditJson(e.target.value)}
            inputProps={{ style: { fontFamily: "monospace", fontSize: 12 } }}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setEditOpen(false)}>Cancel</Button>
          <Button variant="contained" onClick={() => void runEdit()} disabled={busy}>
            Save edit
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
