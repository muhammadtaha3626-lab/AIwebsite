"use client";

import * as React from "react";
import {
  Alert,
  Button,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import {
  EmptyState,
  ErrorState,
  PageHeader,
  SectionCard,
  StatusChip,
} from "@/components/ui";

type RunRow = {
  id: string;
  workflow_name: string;
  client_name: string | null;
  project_name: string | null;
  job_status: string;
  start_time: string;
  completion_time: string | null;
  duration_ms: number | null;
  retry_count: number;
  can_retry?: boolean;
  sanitised_error: string | null;
  correlation_id: string | null;
};

type AlertRow = {
  id: string;
  workflow_key: string;
  sanitised_message: string;
  correlation_id: string | null;
  created_at: string;
};

type HealthRow = {
  integration_key: string;
  display_name: string;
  status: string;
  checked_at: string;
  latency_ms: number | null;
  sanitised_error: string | null;
};

function formatDuration(ms: number | null) {
  if (ms == null) return "—";
  if (ms < 1000) return `${ms} ms`;
  return `${(ms / 1000).toFixed(1)} s`;
}

export function AutomationsMonitoringView() {
  const [runs, setRuns] = React.useState<RunRow[]>([]);
  const [alerts, setAlerts] = React.useState<AlertRow[]>([]);
  const [health, setHealth] = React.useState<HealthRow[]>([]);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  const load = React.useCallback(async () => {
    setError(null);
    const [rRes, hRes] = await Promise.all([
      fetch("/api/v1/automations/runs"),
      fetch("/api/v1/integrations/health"),
    ]);
    const rBody = await rRes.json();
    if (!rRes.ok) {
      throw new Error(rBody?.error?.message ?? "Failed to load runs");
    }
    setRuns(rBody.runs ?? []);
    setAlerts(rBody.open_alerts ?? []);
    setNotice(rBody.notice ?? null);
    if (hRes.ok) {
      const hBody = await hRes.json();
      setHealth(hBody.checks ?? []);
    }
  }, []);

  React.useEffect(() => {
    void load().catch((e) =>
      setError(e instanceof Error ? e.message : "Failed"),
    );
  }, [load]);

  const retry = async (runId: string) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/v1/automations/runs/${runId}/retry`, {
        method: "POST",
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message ?? "Retry failed");
      setNotice(body.notice ?? "Retry queued.");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Retry failed");
    } finally {
      setBusy(false);
    }
  };

  const ack = async (alertId: string) => {
    const res = await fetch(
      `/api/v1/automations/alerts/${alertId}/acknowledge`,
      { method: "POST" },
    );
    if (res.ok) await load();
  };

  const runHealth = async () => {
    setBusy(true);
    try {
      const res = await fetch("/api/v1/integrations/health", { method: "POST" });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message ?? "Health check failed");
      setNotice("Integration health monitor queued via n8n.");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Health check failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Stack spacing={3}>
      <PageHeader
        title="Automations"
        description="Workflow monitoring with bounded retries and failure alerts. Sensitive execution payloads are never shown."
      />

      {error ? <ErrorState title="Automations error" description={error} /> : null}
      {notice ? <Alert severity="info">{notice}</Alert> : null}

      <SectionCard
        title="Failure alerts"
        action={
          <Button size="small" disabled={busy} onClick={() => void runHealth()}>
            Run health monitor
          </Button>
        }
      >
        {alerts.length === 0 ? (
          <Typography color="text.secondary">No open alerts.</Typography>
        ) : (
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Workflow</TableCell>
                <TableCell>Message</TableCell>
                <TableCell>Correlation</TableCell>
                <TableCell>When</TableCell>
                <TableCell />
              </TableRow>
            </TableHead>
            <TableBody>
              {alerts.map((a) => (
                <TableRow key={a.id}>
                  <TableCell>{a.workflow_key}</TableCell>
                  <TableCell>{a.sanitised_message}</TableCell>
                  <TableCell sx={{ fontFamily: "monospace", fontSize: 12 }}>
                    {a.correlation_id ?? "—"}
                  </TableCell>
                  <TableCell>
                    {new Date(a.created_at).toLocaleString()}
                  </TableCell>
                  <TableCell>
                    <Button size="small" onClick={() => void ack(a.id)}>
                      Ack
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </SectionCard>

      <SectionCard title="Workflow runs">
        {runs.length === 0 ? (
          <EmptyState
            title="No workflow executions"
            description="Runs appear after n8n triggers and callbacks."
          />
        ) : (
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Workflow</TableCell>
                <TableCell>Client</TableCell>
                <TableCell>Project</TableCell>
                <TableCell>Status</TableCell>
                <TableCell>Start</TableCell>
                <TableCell>Complete</TableCell>
                <TableCell>Duration</TableCell>
                <TableCell>Retries</TableCell>
                <TableCell>Error</TableCell>
                <TableCell>Correlation</TableCell>
                <TableCell />
              </TableRow>
            </TableHead>
            <TableBody>
              {runs.map((r) => (
                <TableRow key={r.id}>
                  <TableCell>{r.workflow_name}</TableCell>
                  <TableCell>{r.client_name ?? "—"}</TableCell>
                  <TableCell>{r.project_name ?? "—"}</TableCell>
                  <TableCell>
                    <StatusChip label={r.job_status} status={r.job_status} />
                  </TableCell>
                  <TableCell>
                    {new Date(r.start_time).toLocaleString()}
                  </TableCell>
                  <TableCell>
                    {r.completion_time
                      ? new Date(r.completion_time).toLocaleString()
                      : "—"}
                  </TableCell>
                  <TableCell>{formatDuration(r.duration_ms)}</TableCell>
                  <TableCell>{r.retry_count}</TableCell>
                  <TableCell>{r.sanitised_error ?? "—"}</TableCell>
                  <TableCell sx={{ fontFamily: "monospace", fontSize: 12 }}>
                    {r.correlation_id ?? "—"}
                  </TableCell>
                  <TableCell>
                    {r.can_retry ? (
                      <Button
                        size="small"
                        disabled={busy}
                        onClick={() => void retry(r.id)}
                      >
                        Retry
                      </Button>
                    ) : null}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </SectionCard>

      <SectionCard title="Integration health">
        {health.length === 0 ? (
          <Typography color="text.secondary">
            No health checks yet. Status remains not_configured until
            live-verified.
          </Typography>
        ) : (
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Integration</TableCell>
                <TableCell>Status</TableCell>
                <TableCell>Latency</TableCell>
                <TableCell>Checked</TableCell>
                <TableCell>Error</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {health.map((h) => (
                <TableRow key={h.integration_key}>
                  <TableCell>{h.display_name}</TableCell>
                  <TableCell>
                    <StatusChip label={h.status} status={h.status} />
                  </TableCell>
                  <TableCell>
                    {h.latency_ms != null ? `${h.latency_ms} ms` : "—"}
                  </TableCell>
                  <TableCell>
                    {new Date(h.checked_at).toLocaleString()}
                  </TableCell>
                  <TableCell>{h.sanitised_error ?? "—"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </SectionCard>
    </Stack>
  );
}
