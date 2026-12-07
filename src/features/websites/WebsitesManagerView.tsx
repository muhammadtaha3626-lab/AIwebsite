"use client";

import * as React from "react";
import {
  Alert,
  Button,
  FormControl,
  InputLabel,
  Link as MuiLink,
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

type ClientOption = { id: string; email: string; display_name: string | null };
type ProjectOption = { id: string; name: string };
type WebsiteRow = {
  id: string;
  name: string;
  status: string;
  client_id: string;
  project_id: string;
  wp_base_url: string | null;
  wp_connection_status: string;
  wp_environment: string;
  wp_live_native_edit_verified: boolean;
  last_apply_error: { message?: string } | null;
  last_apply_warnings: unknown;
  active_version_id: string | null;
};

type PageMap = {
  id: string;
  platform_page_id: string;
  wp_post_id: number;
  elementor_edit_url: string | null;
  preview_url: string | null;
  status: string;
  content_hash: string | null;
};

type JobRow = {
  id: string;
  job_type: string;
  status: string;
  error: { message?: string } | null;
  warnings: unknown;
  created_at: string;
};

type VersionRow = {
  id: string;
  version_number: number;
  content_hash: string;
};

export function WebsitesManagerView() {
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [clients, setClients] = React.useState<ClientOption[]>([]);
  const [projects, setProjects] = React.useState<ProjectOption[]>([]);
  const [websites, setWebsites] = React.useState<WebsiteRow[]>([]);
  const [clientId, setClientId] = React.useState("");
  const [projectId, setProjectId] = React.useState("");
  const [websiteId, setWebsiteId] = React.useState("");
  const [bundle, setBundle] = React.useState<{
    website: WebsiteRow;
    pages: PageMap[];
    jobs: JobRow[];
    versions: VersionRow[];
    liveNativeEditTest: string;
    notice: string | null;
  } | null>(null);
  const [baseUrl, setBaseUrl] = React.useState("");
  const [versionId, setVersionId] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  const loadClients = React.useCallback(async () => {
    const res = await fetch("/api/v1/clients?pageSize=100");
    const body = await res.json();
    if (!res.ok) throw new Error(body.error?.message ?? "Clients failed");
    setClients(body.items ?? []);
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

  const loadWebsites = React.useCallback(async () => {
    const params = new URLSearchParams();
    if (clientId) params.set("clientId", clientId);
    if (projectId) params.set("projectId", projectId);
    const res = await fetch(`/api/v1/websites?${params}`);
    const body = await res.json();
    if (!res.ok) throw new Error(body.error?.message ?? "Websites failed");
    setWebsites(body.items ?? []);
  }, [clientId, projectId]);

  const loadBundle = React.useCallback(async (id: string) => {
    const res = await fetch(`/api/v1/websites/${id}`);
    const body = await res.json();
    if (!res.ok) throw new Error(body.error?.message ?? "Website bundle failed");
    setBundle(body);
    setVersionId(body.website?.active_version_id ?? body.versions?.[0]?.id ?? "");
    setBaseUrl(body.website?.wp_base_url ?? "");
  }, []);

  const refresh = React.useCallback(async () => {
    setError(null);
    try {
      await loadClients();
      if (clientId) await loadProjects(clientId);
      await loadWebsites();
      if (websiteId) await loadBundle(websiteId);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load");
    }
  }, [clientId, websiteId, loadClients, loadProjects, loadWebsites, loadBundle]);

  React.useEffect(() => {
    void refresh();
  }, [refresh]);

  React.useEffect(() => {
    void loadProjects(clientId);
    setProjectId("");
    setWebsiteId("");
    setBundle(null);
  }, [clientId, loadProjects]);

  React.useEffect(() => {
    void loadWebsites();
    setWebsiteId("");
    setBundle(null);
  }, [projectId, loadWebsites]);

  const ensureWebsite = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/websites", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ clientId, projectId }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error?.message ?? "Create failed");
      setWebsiteId(body.website.id);
      await loadWebsites();
      await loadBundle(body.website.id);
      setNotice("Website record ready for this project.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Create failed");
    } finally {
      setBusy(false);
    }
  };

  const associate = async () => {
    if (!websiteId) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/websites/${websiteId}/associate`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ baseUrl, environment: "staging" }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error?.message ?? "Associate failed");
      setNotice(
        body.note ??
          "Associated. Push identity to WordPress and keep HMAC secret in n8n/wp-config.",
      );
      await loadBundle(websiteId);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Associate failed");
    } finally {
      setBusy(false);
    }
  };

  const applyJob = async (jobType: string) => {
    if (!websiteId) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/websites/${websiteId}/apply`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          jobType,
          websiteVersionId: versionId || null,
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error?.message ?? "Apply failed");
      setNotice(body.notice ?? `Job ${body.job?.id} accepted via n8n.`);
      await loadBundle(websiteId);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Apply failed");
    } finally {
      setBusy(false);
    }
  };

  const warnings = Array.isArray(bundle?.website.last_apply_warnings)
    ? (bundle?.website.last_apply_warnings as string[])
    : [];

  return (
    <Stack spacing={3}>
      <PageHeader
        title="Websites"
        description="Staging WordPress + native Elementor drafts. PoC adapter preserved. Production publish is out of scope for generation."
      />

      {error ? (
        <ErrorState title="Websites error" description={error} onRetry={() => void refresh()} />
      ) : null}
      {notice ? (
        <Alert severity="info" onClose={() => setNotice(null)}>
          {notice}
        </Alert>
      ) : null}

      <SectionCard title="Select site">
        <Stack spacing={2}>
          <Stack direction={{ xs: "column", md: "row" }} spacing={2}>
            <FormControl fullWidth size="small">
              <InputLabel id="ws-client">Client</InputLabel>
              <Select
                labelId="ws-client"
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
              <InputLabel id="ws-project">Project</InputLabel>
              <Select
                labelId="ws-project"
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
            <FormControl fullWidth size="small">
              <InputLabel id="ws-site">Website</InputLabel>
              <Select
                labelId="ws-site"
                label="Website"
                value={websiteId}
                disabled={!projectId}
                onChange={(e) => {
                  const id = String(e.target.value);
                  setWebsiteId(id);
                  void loadBundle(id);
                }}
              >
                {websites.map((w) => (
                  <MenuItem key={w.id} value={w.id}>
                    {w.name} · {w.wp_connection_status}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          </Stack>
          <Button
            variant="outlined"
            disabled={!projectId || busy}
            onClick={() => void ensureWebsite()}
          >
            Ensure website for project
          </Button>
        </Stack>
      </SectionCard>

      {bundle ? (
        <>
          <SectionCard title="Website status">
            <Stack spacing={1}>
              <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                <StatusChip status={bundle.website.status} />
                <StatusChip status={bundle.website.wp_connection_status} />
                <StatusChip status={bundle.website.wp_environment} />
                <StatusChip
                  status={
                    bundle.liveNativeEditTest === "verified"
                      ? "verified"
                      : "pending_manual"
                  }
                />
              </Stack>
              <Typography variant="body2" color="text.secondary">
                {bundle.notice}
              </Typography>
              {bundle.website.last_apply_error?.message ? (
                <Alert severity="error">
                  Generation / apply error: {bundle.website.last_apply_error.message}
                </Alert>
              ) : null}
              {warnings.length > 0 ? (
                <Alert severity="warning">
                  Compatibility warnings: {warnings.join(" · ")}
                </Alert>
              ) : null}
            </Stack>
          </SectionCard>

          <SectionCard title="WordPress staging association">
            <Stack spacing={2}>
              <TextField
                size="small"
                label="Staging base URL"
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                fullWidth
                helperText="Must be disposable staging. HMAC secret stays in n8n / wp-config."
              />
              <Button
                variant="contained"
                disabled={!baseUrl || busy}
                onClick={() => void associate()}
              >
                Associate WordPress site
              </Button>
            </Stack>
          </SectionCard>

          <SectionCard title="Apply version to Elementor drafts">
            <Stack spacing={2}>
              <FormControl fullWidth size="small">
                <InputLabel id="ws-ver">Website version</InputLabel>
                <Select
                  labelId="ws-ver"
                  label="Website version"
                  value={versionId}
                  onChange={(e) => setVersionId(String(e.target.value))}
                >
                  {bundle.versions.map((v) => (
                    <MenuItem key={v.id} value={v.id}>
                      v{v.version_number} · {v.content_hash.slice(0, 10)}…
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
              <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                <Button
                  variant="contained"
                  disabled={!versionId || busy}
                  onClick={() => void applyJob("website_generate")}
                >
                  Generate / apply to drafts
                </Button>
                <Button
                  variant="outlined"
                  disabled={!versionId || busy}
                  onClick={() => void applyJob("page_update")}
                >
                  Generate revision (page update)
                </Button>
                <Button
                  variant="outlined"
                  disabled={busy}
                  onClick={() => void applyJob("asset_sync")}
                >
                  Sync assets
                </Button>
                <Button
                  variant="outlined"
                  disabled={busy}
                  onClick={() => void applyJob("preview")}
                >
                  Preview generation
                </Button>
              </Stack>
            </Stack>
          </SectionCard>

          <SectionCard title="Page listing">
            {bundle.pages.length === 0 ? (
              <EmptyState
                title="No mapped pages"
                description="Apply a website version to create draft Elementor pages."
              />
            ) : (
              <Stack spacing={1}>
                {bundle.pages.map((p) => (
                  <Stack
                    key={p.id}
                    direction={{ xs: "column", sm: "row" }}
                    spacing={1}
                    alignItems={{ sm: "center" }}
                    justifyContent="space-between"
                    sx={{ py: 1, borderBottom: 1, borderColor: "divider" }}
                  >
                    <Typography variant="body2">
                      {p.platform_page_id} · WP #{p.wp_post_id} · {p.status}
                    </Typography>
                    <Stack direction="row" spacing={1}>
                      {p.preview_url ? (
                        <MuiLink href={p.preview_url} target="_blank" rel="noreferrer">
                          Preview
                        </MuiLink>
                      ) : null}
                      {p.elementor_edit_url ? (
                        <MuiLink
                          href={p.elementor_edit_url}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Open in Elementor
                        </MuiLink>
                      ) : null}
                    </Stack>
                  </Stack>
                ))}
              </Stack>
            )}
          </SectionCard>

          <SectionCard title="Apply jobs">
            {bundle.jobs.length === 0 ? (
              <EmptyState title="No jobs" description="Generation and sync jobs appear here." />
            ) : (
              <Stack spacing={1}>
                {bundle.jobs.map((j) => (
                  <Stack key={j.id} spacing={0.5} sx={{ py: 1, borderBottom: 1, borderColor: "divider" }}>
                    <Stack direction="row" spacing={1} alignItems="center">
                      <StatusChip status={j.status} />
                      <Typography variant="body2">
                        {j.job_type} · {new Date(j.created_at).toLocaleString()}
                      </Typography>
                    </Stack>
                    {j.error?.message ? (
                      <Typography variant="body2" color="error">
                        {j.error.message}
                      </Typography>
                    ) : null}
                  </Stack>
                ))}
              </Stack>
            )}
          </SectionCard>
        </>
      ) : (
        <EmptyState
          title="Select or create a website"
          description="Associate a staging WordPress site per client project to prevent cross-client updates."
        />
      )}
    </Stack>
  );
}
