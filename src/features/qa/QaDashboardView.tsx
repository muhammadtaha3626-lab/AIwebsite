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
  EmptyState,
  ErrorState,
  PageHeader,
  SectionCard,
  StatusChip,
} from "@/components/ui";

type WebsiteRow = {
  id: string;
  name: string;
  lifecycle_status: string;
  staging_url: string | null;
  current_version_id: string | null;
};

type ReportRow = {
  id: string;
  website_id: string | null;
  website_version_id: string;
  status: string;
  content_hash: string | null;
  summary: { passed?: number; failed?: number; warnings?: number };
  passed_checks: unknown[];
  failed_checks: unknown[];
  warnings: unknown[];
  required_corrections: string[];
  screenshot_refs: Array<{ viewport: string; storageKey?: string | null }>;
  created_at: string;
  target_url: string | null;
};

export function QaDashboardView() {
  const [websites, setWebsites] = React.useState<WebsiteRow[]>([]);
  const [reports, setReports] = React.useState<ReportRow[]>([]);
  const [websiteId, setWebsiteId] = React.useState("");
  const [selected, setSelected] = React.useState<ReportRow | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  const load = React.useCallback(async (wid?: string) => {
    setError(null);
    const q = wid ? `?websiteId=${wid}` : "";
    const res = await fetch(`/api/v1/qa/reports${q}`);
    const body = await res.json();
    if (!res.ok) throw new Error(body?.error?.message ?? "Failed to load QA");
    setWebsites(body.websites ?? []);
    setReports(body.reports ?? []);
  }, []);

  React.useEffect(() => {
    void load().catch((e) => setError(e instanceof Error ? e.message : "Failed"));
  }, [load]);

  const runQa = async () => {
    const site = websites.find((w) => w.id === websiteId);
    if (!site?.current_version_id) {
      setError("Select a website with a current version.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/versions/${site.current_version_id}/qa`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetUrl: site.staging_url }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message ?? "QA start failed");
      setNotice(body.notice ?? "QA queued via n8n → qa-runner.");
      await load(websiteId || undefined);
    } catch (e) {
      setError(e instanceof Error ? e.message : "QA failed");
    } finally {
      setBusy(false);
    }
  };

  const filtered = websiteId
    ? reports.filter((r) => r.website_id === websiteId)
    : reports;

  return (
    <Stack spacing={3}>
      <PageHeader
        title="Quality assurance"
        description="Playwright checks run in a dedicated qa-runner environment coordinated by n8n. Publishing requires passed QA, matching content hash, client approval, and agency authorisation."
      />

      {error ? (
        <ErrorState title="QA error" description={error} onRetry={() => void load()} />
      ) : null}
      {notice ? (
        <Alert severity="success" onClose={() => setNotice(null)}>
          {notice}
        </Alert>
      ) : null}

      <SectionCard title="Run QA">
        <Stack direction={{ xs: "column", md: "row" }} spacing={2}>
          <FormControl fullWidth size="small">
            <InputLabel id="qa-site">Website</InputLabel>
            <Select
              labelId="qa-site"
              label="Website"
              value={websiteId}
              onChange={(e) => {
                const id = String(e.target.value);
                setWebsiteId(id);
                void load(id);
              }}
            >
              {websites.map((w) => (
                <MenuItem key={w.id} value={w.id}>
                  {w.name} · {w.lifecycle_status}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
          <Button
            variant="contained"
            disabled={!websiteId || busy}
            onClick={() => void runQa()}
          >
            Queue QA
          </Button>
        </Stack>
      </SectionCard>

      <SectionCard title="QA history">
        {!filtered.length ? (
          <EmptyState title="No reports" description="Queue a QA run to see results." />
        ) : (
          <Stack spacing={1}>
            {filtered.map((r) => (
              <Box
                key={r.id}
                sx={{
                  display: "flex",
                  gap: 2,
                  py: 1.5,
                  borderBottom: 1,
                  borderColor: "divider",
                  cursor: "pointer",
                  alignItems: "center",
                }}
                onClick={() => setSelected(r)}
              >
                <StatusChip status={r.status} />
                <Typography variant="body2" sx={{ flex: 1 }}>
                  {new Date(r.created_at).toLocaleString()} · passed{" "}
                  {r.summary?.passed ?? 0} · failed {r.summary?.failed ?? 0} ·
                  warnings {r.summary?.warnings ?? 0}
                </Typography>
                <Button size="small">Details</Button>
              </Box>
            ))}
          </Stack>
        )}
      </SectionCard>

      {selected ? (
        <SectionCard title="Report detail">
          <Stack spacing={2}>
            <Stack direction="row" spacing={1} flexWrap="wrap">
              <StatusChip status={selected.status} />
              <Typography variant="caption">
                {selected.content_hash?.slice(0, 16)}…
              </Typography>
            </Stack>
            <Typography variant="subtitle2">
              Passed ({Array.isArray(selected.passed_checks) ? selected.passed_checks.length : 0})
            </Typography>
            <Typography variant="subtitle2" color="error.main">
              Failed ({Array.isArray(selected.failed_checks) ? selected.failed_checks.length : 0})
            </Typography>
            <Typography variant="subtitle2" color="warning.main">
              Warnings ({Array.isArray(selected.warnings) ? selected.warnings.length : 0})
            </Typography>
            <Box>
              <Typography variant="subtitle2">Required corrections</Typography>
              {(selected.required_corrections ?? []).length === 0 ? (
                <Typography variant="body2" color="text.secondary">
                  None
                </Typography>
              ) : (
                <Stack component="ul" sx={{ pl: 2, m: 0 }}>
                  {selected.required_corrections.map((c) => (
                    <li key={c}>
                      <Typography variant="body2">{c}</Typography>
                    </li>
                  ))}
                </Stack>
              )}
            </Box>
            <Box>
              <Typography variant="subtitle2">Screenshots</Typography>
              <Stack direction="row" spacing={1} flexWrap="wrap">
                {(selected.screenshot_refs ?? []).map((s, i) => (
                  <StatusChip key={`${s.viewport}-${i}`} status={s.viewport} />
                ))}
                {!selected.screenshot_refs?.length ? (
                  <Typography variant="body2" color="text.secondary">
                    No screenshot refs yet
                  </Typography>
                ) : null}
              </Stack>
            </Box>
          </Stack>
        </SectionCard>
      ) : null}
    </Stack>
  );
}
