"use client";

import * as React from "react";
import type { GridColDef, GridPaginationModel } from "@mui/x-data-grid";
import {
  Alert,
  Button,
  Checkbox,
  FormControl,
  FormControlLabel,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import {
  DataTable,
  EmptyState,
  ErrorState,
  PageHeader,
  SectionCard,
  StatusChip,
} from "@/components/ui";

type ClientOption = { id: string; email: string; display_name: string | null };
type ProjectOption = { id: string; name: string };
type RequirementOption = {
  id: string;
  version_number: number;
  status: string;
};
type VersionOption = {
  id: string;
  version_number: number;
  content_hash: string;
  provider: string | null;
};
type ProviderOption = {
  id: string;
  provider: string;
  model: string;
  display_name: string;
  enabled: boolean;
  live_verified: boolean;
  integration_status: string;
  notes: string | null;
};
type JobRow = {
  id: string;
  provider: string;
  model: string;
  status: string;
  generation_mode: string;
  validation_attempts: number;
  result_version_id: string | null;
  token_usage: unknown;
  cost_estimate: unknown;
  error: unknown;
  created_at: string;
  finished_at: string | null;
  input_refs?: { liveVerified?: boolean };
};

const MODES = [
  { value: "new_design", label: "New design generation" },
  { value: "revise_design", label: "Existing design revision" },
  { value: "page", label: "Page-specific generation" },
  { value: "component", label: "Component-specific generation" },
] as const;

export function AiGenerationStudioView() {
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [clients, setClients] = React.useState<ClientOption[]>([]);
  const [projects, setProjects] = React.useState<ProjectOption[]>([]);
  const [requirements, setRequirements] = React.useState<RequirementOption[]>(
    [],
  );
  const [versions, setVersions] = React.useState<VersionOption[]>([]);
  const [providers, setProviders] = React.useState<ProviderOption[]>([]);
  const [jobs, setJobs] = React.useState<JobRow[]>([]);
  const [jobTotal, setJobTotal] = React.useState(0);
  const [pagination, setPagination] = React.useState<GridPaginationModel>({
    page: 0,
    pageSize: 10,
  });
  const [busy, setBusy] = React.useState(false);

  const [clientId, setClientId] = React.useState("");
  const [projectId, setProjectId] = React.useState("");
  const [requirementVersionId, setRequirementVersionId] = React.useState("");
  const [provider, setProvider] = React.useState("");
  const [model, setModel] = React.useState("");
  const [mode, setMode] = React.useState<string>("new_design");
  const [instructions, setInstructions] = React.useState("");
  const [baseWebsiteVersionId, setBaseWebsiteVersionId] = React.useState("");
  const [targetPageId, setTargetPageId] = React.useState("");
  const [targetComponentId, setTargetComponentId] = React.useState("");
  const [requestAlternatives, setRequestAlternatives] = React.useState(false);
  const [altProvider, setAltProvider] = React.useState("");
  const [altModel, setAltModel] = React.useState("");

  const modelsForProvider = providers.filter((p) => p.provider === provider);
  const selectedModel = modelsForProvider.find((m) => m.model === model);

  const loadClients = React.useCallback(async () => {
    const res = await fetch("/api/v1/clients?pageSize=100");
    const body = await res.json();
    if (!res.ok) throw new Error(body.error?.message ?? "Clients failed");
    setClients(body.items ?? []);
  }, []);

  const loadProviders = React.useCallback(async () => {
    const res = await fetch("/api/v1/ai/providers");
    const body = await res.json();
    if (!res.ok) throw new Error(body.error?.message ?? "Providers failed");
    setProviders(body.items ?? []);
  }, []);

  const loadProjects = React.useCallback(async (cid: string) => {
    if (!cid) {
      setProjects([]);
      return;
    }
    const res = await fetch(`/api/v1/clients/${cid}/projects`);
    const body = await res.json();
    if (!res.ok) throw new Error(body.error?.message ?? "Projects failed");
    setProjects(body.items ?? []);
  }, []);

  const loadRequirements = React.useCallback(async (pid: string) => {
    if (!pid) {
      setRequirements([]);
      return;
    }
    const res = await fetch(
      `/api/v1/projects/${pid}/requirements?status=approved`,
    );
    const body = await res.json();
    if (!res.ok) throw new Error(body.error?.message ?? "Requirements failed");
    setRequirements(body.items ?? []);
  }, []);

  const loadVersions = React.useCallback(async (pid: string) => {
    if (!pid) {
      setVersions([]);
      return;
    }
    const res = await fetch(`/api/v1/projects/${pid}/website-versions`);
    const body = await res.json();
    if (!res.ok) throw new Error(body.error?.message ?? "Versions failed");
    setVersions(body.items ?? []);
  }, []);

  const loadJobs = React.useCallback(async () => {
    if (!projectId) {
      setJobs([]);
      setJobTotal(0);
      return;
    }
    const params = new URLSearchParams({
      page: String(pagination.page + 1),
      pageSize: String(pagination.pageSize),
    });
    const res = await fetch(
      `/api/v1/projects/${projectId}/generations?${params}`,
    );
    const body = await res.json();
    if (!res.ok) throw new Error(body.error?.message ?? "Jobs failed");
    setJobs(body.items ?? []);
    setJobTotal(body.total ?? 0);
  }, [projectId, pagination.page, pagination.pageSize]);

  const refresh = React.useCallback(async () => {
    setError(null);
    try {
      await Promise.all([loadClients(), loadProviders()]);
      if (clientId) await loadProjects(clientId);
      if (projectId) {
        await Promise.all([
          loadRequirements(projectId),
          loadVersions(projectId),
          loadJobs(),
        ]);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load");
    }
  }, [
    clientId,
    projectId,
    loadClients,
    loadProviders,
    loadProjects,
    loadRequirements,
    loadVersions,
    loadJobs,
  ]);

  React.useEffect(() => {
    void refresh();
  }, [refresh]);

  React.useEffect(() => {
    void loadProjects(clientId);
    setProjectId("");
  }, [clientId, loadProjects]);

  React.useEffect(() => {
    void loadRequirements(projectId);
    void loadVersions(projectId);
    setRequirementVersionId("");
    setBaseWebsiteVersionId("");
  }, [projectId, loadRequirements, loadVersions]);

  React.useEffect(() => {
    setModel("");
  }, [provider]);

  const needsBase =
    mode === "revise_design" || mode === "page" || mode === "component";

  const startJob = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/v1/projects/${projectId}/generations`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          provider,
          model,
          requirementVersionId,
          mode,
          instructions: instructions || null,
          baseWebsiteVersionId: needsBase ? baseWebsiteVersionId || null : null,
          targetPageId: mode === "page" ? targetPageId || null : null,
          targetComponentId:
            mode === "component" ? targetComponentId || null : null,
          requestAlternatives,
          alternativeProviders:
            requestAlternatives && altProvider && altModel
              ? [{ provider: altProvider, model: altModel }]
              : [],
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error?.message ?? "Generation failed");
      const altNote = body.alternatives?.length
        ? ` + ${body.alternatives.length} explicit alternative job(s).`
        : "";
      setNotice(
        (body.notice ??
          (body.liveVerified
            ? `Job ${body.job?.id} accepted.`
            : `Job ${body.job?.id} accepted. Provider is not live-verified — do not treat as a successful live integration.`)) +
          altNote +
          (body.estimatedTokens != null
            ? ` Estimated context tokens: ${body.estimatedTokens}.`
            : ""),
      );
      await loadJobs();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Generation failed");
    } finally {
      setBusy(false);
    }
  };

  const retryJob = async (jobId: string) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/generations/${jobId}/retry`, {
        method: "POST",
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error?.message ?? "Retry failed");
      setNotice(`Retry queued as ${body.job?.id}`);
      await loadJobs();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Retry failed");
    } finally {
      setBusy(false);
    }
  };

  const columns: GridColDef[] = [
    {
      field: "status",
      headerName: "Status",
      width: 120,
      renderCell: (p) => <StatusChip status={String(p.value)} />,
    },
    { field: "provider", headerName: "Provider", width: 110 },
    { field: "model", headerName: "Model", flex: 1, minWidth: 140 },
    { field: "generation_mode", headerName: "Mode", width: 130 },
    {
      field: "validation_attempts",
      headerName: "Val.",
      width: 70,
    },
    {
      field: "created_at",
      headerName: "Created",
      width: 160,
      valueGetter: (_v, row) =>
        row.created_at ? new Date(row.created_at).toLocaleString() : "",
    },
    {
      field: "actions",
      headerName: "",
      width: 110,
      sortable: false,
      renderCell: (params) =>
        params.row.status === "failed" ? (
          <Button
            size="small"
            disabled={busy}
            onClick={() => void retryJob(String(params.id))}
          >
            Retry
          </Button>
        ) : null,
    },
  ];

  return (
    <Stack spacing={3}>
      <PageHeader
        title="AI Generation Studio"
        description="Provider-independent website generation via n8n. Credentials stay in n8n. Cursor is never a runtime provider."
      />

      {error ? (
        <ErrorState
          title="Studio error"
          description={error}
          onRetry={() => void refresh()}
        />
      ) : null}
      {notice ? (
        <Alert severity="info" onClose={() => setNotice(null)}>
          {notice}
        </Alert>
      ) : null}

      <SectionCard title="Generation request">
        <Stack spacing={2}>
          <Stack direction={{ xs: "column", md: "row" }} spacing={2}>
            <FormControl fullWidth size="small">
              <InputLabel id="gen-client">Client</InputLabel>
              <Select
                labelId="gen-client"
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
              <InputLabel id="gen-project">Project</InputLabel>
              <Select
                labelId="gen-project"
                label="Project"
                value={projectId}
                disabled={!clientId}
                onChange={(e) => setProjectId(String(e.target.value))}
              >
                {projects.map((p) => (
                  <MenuItem key={p.id} value={p.id}>
                    {p.name}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          </Stack>

          <FormControl fullWidth size="small">
            <InputLabel id="gen-req">Approved requirements</InputLabel>
            <Select
              labelId="gen-req"
              label="Approved requirements"
              value={requirementVersionId}
              disabled={!projectId}
              onChange={(e) => setRequirementVersionId(String(e.target.value))}
            >
              {requirements.map((r) => (
                <MenuItem key={r.id} value={r.id}>
                  v{r.version_number} · {r.status}
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          <Stack direction={{ xs: "column", md: "row" }} spacing={2}>
            <FormControl fullWidth size="small">
              <InputLabel id="gen-provider">Provider</InputLabel>
              <Select
                labelId="gen-provider"
                label="Provider"
                value={provider}
                onChange={(e) => setProvider(String(e.target.value))}
              >
                <MenuItem value="openai">OpenAI GPT</MenuItem>
                <MenuItem value="gemini">Google Gemini</MenuItem>
                <MenuItem value="anthropic">Anthropic Claude</MenuItem>
              </Select>
            </FormControl>
            <FormControl fullWidth size="small">
              <InputLabel id="gen-model">Model</InputLabel>
              <Select
                labelId="gen-model"
                label="Model"
                value={model}
                disabled={!provider}
                onChange={(e) => setModel(String(e.target.value))}
              >
                {modelsForProvider.map((m) => (
                  <MenuItem key={m.id} value={m.model} disabled={!m.enabled}>
                    {m.display_name}
                    {!m.enabled ? " (disabled)" : ""}
                    {m.integration_status !== "configured"
                      ? ` · ${m.integration_status}`
                      : ""}
                    {!m.live_verified ? " · not live-verified" : ""}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          </Stack>

          {selectedModel ? (
            <Typography variant="body2" color="text.secondary">
              {selectedModel.notes ||
                "Model IDs are configurable — not assumed to be the latest."}
            </Typography>
          ) : null}

          <FormControl fullWidth size="small">
            <InputLabel id="gen-mode">Generation mode</InputLabel>
            <Select
              labelId="gen-mode"
              label="Generation mode"
              value={mode}
              onChange={(e) => setMode(String(e.target.value))}
            >
              {MODES.map((m) => (
                <MenuItem key={m.value} value={m.value}>
                  {m.label}
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          {needsBase ? (
            <FormControl fullWidth size="small">
              <InputLabel id="gen-base">Base website version</InputLabel>
              <Select
                labelId="gen-base"
                label="Base website version"
                value={baseWebsiteVersionId}
                onChange={(e) =>
                  setBaseWebsiteVersionId(String(e.target.value))
                }
              >
                {versions.map((v) => (
                  <MenuItem key={v.id} value={v.id}>
                    v{v.version_number} · {v.content_hash.slice(0, 10)}…
                    {v.provider ? ` · ${v.provider}` : ""}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          ) : null}

          {mode === "page" ? (
            <TextField
              size="small"
              label="Target page ID"
              value={targetPageId}
              onChange={(e) => setTargetPageId(e.target.value)}
              fullWidth
            />
          ) : null}
          {mode === "component" ? (
            <TextField
              size="small"
              label="Target component ID"
              value={targetComponentId}
              onChange={(e) => setTargetComponentId(e.target.value)}
              fullWidth
            />
          ) : null}

          <TextField
            label="Generation instructions"
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            multiline
            minRows={3}
            fullWidth
            helperText="Untrusted free text — validated website JSON only; no arbitrary code execution. Only the selected provider is called unless you explicitly request alternatives."
          />

          <FormControlLabel
            control={
              <Checkbox
                checked={requestAlternatives}
                onChange={(e) => setRequestAlternatives(e.target.checked)}
              />
            }
            label="Explicitly request one additional provider alternative (never auto-calls all three)"
          />

          {requestAlternatives ? (
            <Stack direction={{ xs: "column", md: "row" }} spacing={2}>
              <FormControl fullWidth size="small">
                <InputLabel id="gen-alt-provider">Alternative provider</InputLabel>
                <Select
                  labelId="gen-alt-provider"
                  label="Alternative provider"
                  value={altProvider}
                  onChange={(e) => {
                    setAltProvider(String(e.target.value));
                    setAltModel("");
                  }}
                >
                  {["openai", "gemini", "anthropic"]
                    .filter((p) => p !== provider)
                    .map((p) => (
                      <MenuItem key={p} value={p}>
                        {p}
                      </MenuItem>
                    ))}
                </Select>
              </FormControl>
              <FormControl fullWidth size="small">
                <InputLabel id="gen-alt-model">Alternative model</InputLabel>
                <Select
                  labelId="gen-alt-model"
                  label="Alternative model"
                  value={altModel}
                  disabled={!altProvider}
                  onChange={(e) => setAltModel(String(e.target.value))}
                >
                  {providers
                    .filter((p) => p.provider === altProvider)
                    .map((m) => (
                      <MenuItem key={m.id} value={m.model} disabled={!m.enabled}>
                        {m.display_name}
                      </MenuItem>
                    ))}
                </Select>
              </FormControl>
            </Stack>
          ) : null}

          <Button
            variant="contained"
            disabled={
              busy ||
              !projectId ||
              !requirementVersionId ||
              !provider ||
              !model ||
              (needsBase && !baseWebsiteVersionId) ||
              (mode === "page" && !targetPageId) ||
              (mode === "component" && !targetComponentId) ||
              (requestAlternatives && (!altProvider || !altModel))
            }
            onClick={() => void startJob()}
          >
            Start generation
          </Button>
        </Stack>
      </SectionCard>

      <SectionCard title="Generation history">
        {!projectId ? (
          <EmptyState
            title="Select a project"
            description="Job progress, failures, and retries appear here."
          />
        ) : (
          <DataTable
            rows={jobs}
            columns={columns}
            rowCount={jobTotal}
            paginationMode="server"
            paginationModel={pagination}
            onPaginationModelChange={setPagination}
          />
        )}
      </SectionCard>
    </Stack>
  );
}
