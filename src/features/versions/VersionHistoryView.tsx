"use client";

import * as React from "react";
import {
  Alert,
  Box,
  Button,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  Typography,
} from "@mui/material";
import {
  ConfirmDialog,
  EmptyState,
  ErrorState,
  PageHeader,
  SectionCard,
  StatusChip,
} from "@/components/ui";

type ClientOption = { id: string; email: string; display_name: string | null };
type ProjectOption = { id: string; name: string };
type WebsiteOption = { id: string; name: string };

type VersionRow = {
  id: string;
  version_number: number;
  origin: string;
  provider: string | null;
  model: string | null;
  content_hash: string;
  integrity_checksum: string;
  created_at: string;
  restored_from_version_id: string | null;
  preview_screenshot_refs: unknown;
};

type ApprovalRow = {
  id: string;
  website_version_id: string;
  status: string;
  scope: string;
};

type QaRow = {
  id: string;
  website_version_id: string;
  status: string;
};

function providerLabel(v: VersionRow): string {
  if (v.origin === "restore") return "Restore (saved snapshot)";
  if (!v.provider) return v.origin;
  return `${v.provider}${v.model ? ` / ${v.model}` : ""}`;
}

function thumbUrl(refs: unknown): string | null {
  if (!Array.isArray(refs) || refs.length === 0) return null;
  const first = refs[0];
  if (typeof first === "string") return first;
  if (first && typeof first === "object" && "url" in first) {
    return String((first as { url: unknown }).url);
  }
  return null;
}

export function VersionHistoryView() {
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [clients, setClients] = React.useState<ClientOption[]>([]);
  const [projects, setProjects] = React.useState<ProjectOption[]>([]);
  const [websites, setWebsites] = React.useState<WebsiteOption[]>([]);
  const [clientId, setClientId] = React.useState("");
  const [projectId, setProjectId] = React.useState("");
  const [websiteId, setWebsiteId] = React.useState("");
  const [versions, setVersions] = React.useState<VersionRow[]>([]);
  const [approvals, setApprovals] = React.useState<ApprovalRow[]>([]);
  const [qaReports, setQaReports] = React.useState<QaRow[]>([]);
  const [currentVersionId, setCurrentVersionId] = React.useState<string | null>(
    null,
  );
  const [publishedVersionId, setPublishedVersionId] = React.useState<
    string | null
  >(null);
  const [compareLeft, setCompareLeft] = React.useState("");
  const [compareRight, setCompareRight] = React.useState("");
  const [compareResult, setCompareResult] = React.useState<{
    sameContentHash: boolean;
    sameIntegrity: boolean;
    changedPaths: string[];
    leftProvider: string | null;
    rightProvider: string | null;
  } | null>(null);
  const [restoreId, setRestoreId] = React.useState<string | null>(null);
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

  const loadHistory = React.useCallback(async (wid: string) => {
    const res = await fetch(`/api/v1/websites/${wid}/versions`);
    const body = await res.json();
    if (!res.ok) throw new Error(body.error?.message ?? "Versions failed");
    setVersions(body.versions ?? []);
    setApprovals(body.approvals ?? []);
    setQaReports(body.qaReports ?? []);
    setCurrentVersionId(body.currentVersionId ?? null);
    setPublishedVersionId(body.publishedVersionId ?? null);
    const list = (body.versions ?? []) as VersionRow[];
    if (list.length >= 2) {
      setCompareLeft(list[1]!.id);
      setCompareRight(list[0]!.id);
    }
  }, []);

  const refresh = React.useCallback(async () => {
    setError(null);
    try {
      await loadClients();
      if (clientId) await loadProjects(clientId);
      await loadWebsites();
      if (websiteId) await loadHistory(websiteId);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load");
    }
  }, [clientId, websiteId, loadClients, loadProjects, loadWebsites, loadHistory]);

  React.useEffect(() => {
    void refresh();
  }, [refresh]);

  React.useEffect(() => {
    void loadProjects(clientId);
    setProjectId("");
    setWebsiteId("");
  }, [clientId, loadProjects]);

  React.useEffect(() => {
    void loadWebsites();
    setWebsiteId("");
  }, [projectId, loadWebsites]);

  const runCompare = async () => {
    if (!compareLeft || !compareRight) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/v1/versions/compare?left=${compareLeft}&right=${compareRight}`,
      );
      const body = await res.json();
      if (!res.ok) throw new Error(body.error?.message ?? "Compare failed");
      setCompareResult(body);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Compare failed");
    } finally {
      setBusy(false);
    }
  };

  const runRestore = async () => {
    if (!restoreId) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/versions/${restoreId}/restore`, {
        method: "POST",
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error?.message ?? "Restore failed");
      setNotice(
        body.notice ??
          `Restored as v${body.newVersion?.versionNumber} from saved snapshot (not AI).`,
      );
      setRestoreId(null);
      if (websiteId) await loadHistory(websiteId);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Restore failed");
    } finally {
      setBusy(false);
    }
  };

  const approvalFor = (versionId: string) =>
    approvals.find((a) => a.website_version_id === versionId);
  const qaFor = (versionId: string) =>
    qaReports.find((q) => q.website_version_id === versionId);

  return (
    <Stack spacing={3}>
      <PageHeader
        title="Version history"
        description="Provider-independent immutable snapshots. Restore creates a new version from saved data — never AI regeneration. Newer versions are never deleted."
      />

      {error ? (
        <ErrorState title="Versions error" description={error} onRetry={() => void refresh()} />
      ) : null}
      {notice ? (
        <Alert severity="success" onClose={() => setNotice(null)}>
          {notice}
        </Alert>
      ) : null}

      <SectionCard title="Website">
        <Stack direction={{ xs: "column", md: "row" }} spacing={2}>
          <FormControl fullWidth size="small">
            <InputLabel id="vh-client">Client</InputLabel>
            <Select
              labelId="vh-client"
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
            <InputLabel id="vh-project">Project</InputLabel>
            <Select
              labelId="vh-project"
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
            <InputLabel id="vh-site">Website</InputLabel>
            <Select
              labelId="vh-site"
              label="Website"
              value={websiteId}
              disabled={!projectId}
              onChange={(e) => {
                const id = String(e.target.value);
                setWebsiteId(id);
                void loadHistory(id);
              }}
            >
              {websites.map((w) => (
                <MenuItem key={w.id} value={w.id}>
                  {w.name}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        </Stack>
      </SectionCard>

      <SectionCard title="Version timeline">
        {!websiteId ? (
          <EmptyState title="Select a website" description="Timeline appears here." />
        ) : versions.length === 0 ? (
          <EmptyState title="No versions" description="Generate a website version first." />
        ) : (
          <Stack spacing={1.5}>
            {versions.map((v) => {
              const thumb = thumbUrl(v.preview_screenshot_refs);
              const approval = approvalFor(v.id);
              const qa = qaFor(v.id);
              return (
                <Box
                  key={v.id}
                  sx={{
                    display: "flex",
                    gap: 2,
                    py: 1.5,
                    borderBottom: 1,
                    borderColor: "divider",
                    alignItems: "flex-start",
                  }}
                >
                  <Box
                    sx={{
                      width: 72,
                      height: 48,
                      bgcolor: "action.hover",
                      borderRadius: 1,
                      overflow: "hidden",
                      flexShrink: 0,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    {thumb ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={thumb}
                        alt=""
                        width={72}
                        height={48}
                        style={{ objectFit: "cover" }}
                      />
                    ) : (
                      <Typography variant="caption" color="text.secondary">
                        No preview
                      </Typography>
                    )}
                  </Box>
                  <Stack spacing={0.5} flex={1}>
                    <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                      <Typography variant="subtitle2">v{v.version_number}</Typography>
                      <StatusChip status={providerLabel(v)} />
                      {v.id === currentVersionId ? (
                        <StatusChip status="current" />
                      ) : null}
                      {v.id === publishedVersionId ? (
                        <StatusChip status="published" />
                      ) : null}
                      {approval ? (
                        <StatusChip status={`approval:${approval.status}`} />
                      ) : (
                        <StatusChip status="approval:none" />
                      )}
                      {qa ? <StatusChip status={`qa:${qa.status}`} /> : null}
                    </Stack>
                    <Typography variant="body2" color="text.secondary">
                      {new Date(v.created_at).toLocaleString()} · hash{" "}
                      {v.content_hash.slice(0, 10)}… · integrity{" "}
                      {v.integrity_checksum.slice(0, 10)}…
                      {v.restored_from_version_id
                        ? ` · restored from ${v.restored_from_version_id.slice(0, 8)}…`
                        : ""}
                    </Typography>
                  </Stack>
                  <Button
                    size="small"
                    variant="outlined"
                    disabled={busy}
                    onClick={() => setRestoreId(v.id)}
                  >
                    Restore
                  </Button>
                </Box>
              );
            })}
          </Stack>
        )}
      </SectionCard>

      <SectionCard title="Version comparison">
        <Stack spacing={2}>
          <Stack direction={{ xs: "column", md: "row" }} spacing={2}>
            <FormControl fullWidth size="small">
              <InputLabel id="cmp-l">Left</InputLabel>
              <Select
                labelId="cmp-l"
                label="Left"
                value={compareLeft}
                onChange={(e) => setCompareLeft(String(e.target.value))}
              >
                {versions.map((v) => (
                  <MenuItem key={v.id} value={v.id}>
                    v{v.version_number} · {providerLabel(v)}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <FormControl fullWidth size="small">
              <InputLabel id="cmp-r">Right</InputLabel>
              <Select
                labelId="cmp-r"
                label="Right"
                value={compareRight}
                onChange={(e) => setCompareRight(String(e.target.value))}
              >
                {versions.map((v) => (
                  <MenuItem key={v.id} value={v.id}>
                    v{v.version_number} · {providerLabel(v)}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <Button
              variant="contained"
              disabled={!compareLeft || !compareRight || busy}
              onClick={() => void runCompare()}
            >
              Compare
            </Button>
          </Stack>
          {compareResult ? (
            <Stack spacing={1}>
              <Typography variant="body2">
                Same content hash: {String(compareResult.sameContentHash)} · Same
                integrity: {String(compareResult.sameIntegrity)}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Providers: {compareResult.leftProvider ?? "—"} vs{" "}
                {compareResult.rightProvider ?? "—"}
              </Typography>
              <Typography variant="body2">
                Changed paths ({compareResult.changedPaths.length}
                {compareResult.changedPaths.length >= 50 ? "+" : ""}):{" "}
                {compareResult.changedPaths.slice(0, 20).join(", ") || "none"}
              </Typography>
            </Stack>
          ) : null}
        </Stack>
      </SectionCard>

      <ConfirmDialog
        open={Boolean(restoreId)}
        title="Restore this version?"
        description="Creates a new immutable version from the saved snapshot (not AI). Staging restore + fresh QA/approval. Newer versions stay accessible."
        confirmLabel="Restore"
        onConfirm={() => void runRestore()}
        onClose={() => setRestoreId(null)}
      />
    </Stack>
  );
}
