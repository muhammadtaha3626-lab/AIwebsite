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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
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

type BackupRow = {
  id: string;
  backup_type: string;
  status: string;
  size_bytes: number | null;
  created_at: string;
  completed_at: string | null;
  verification_status: string;
  independent_storage_status: string;
  website_id: string | null;
  checksum_sha256: string | null;
};

type ScheduleRow = {
  id: string;
  name: string;
  cron_expression: string;
  enabled: boolean;
  backup_types: string[];
  storage_target: string;
};

type RecoveryRow = {
  id: string;
  backup_id: string;
  environment: string;
  status: string;
  restore_verified: boolean;
  created_at: string;
  finished_at: string | null;
};

function formatBytes(n: number | null) {
  if (n == null) return "—";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

export function BackupsDashboardView() {
  const [backups, setBackups] = React.useState<BackupRow[]>([]);
  const [schedules, setSchedules] = React.useState<ScheduleRow[]>([]);
  const [recoveries, setRecoveries] = React.useState<RecoveryRow[]>([]);
  const [websites, setWebsites] = React.useState<
    Array<{ id: string; name: string }>
  >([]);
  const [websiteId, setWebsiteId] = React.useState("");
  const [backupType, setBackupType] = React.useState("website_json");
  const [notice, setNotice] = React.useState<string | null>(null);
  const [retentionNotice, setRetentionNotice] = React.useState<string | null>(
    null,
  );
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [scheduleName, setScheduleName] = React.useState("Nightly website backup");
  const [cron, setCron] = React.useState("0 2 * * *");

  const load = React.useCallback(async () => {
    setError(null);
    const [bRes, wRes] = await Promise.all([
      fetch("/api/v1/backups"),
      fetch("/api/v1/websites"),
    ]);
    const body = await bRes.json();
    if (!bRes.ok) throw new Error(body?.error?.message ?? "Failed to load backups");
    setBackups(body.backups ?? []);
    setSchedules(body.schedules ?? []);
    setRecoveries(body.recoveries ?? []);
    setNotice(body.notice ?? null);
    setRetentionNotice(body.retentionNotice ?? null);
    if (wRes.ok) {
      const wBody = await wRes.json();
      setWebsites(
        (wBody.websites ?? wBody.items ?? []).map(
          (w: { id: string; name: string }) => ({
            id: w.id,
            name: w.name,
          }),
        ),
      );
    }
  }, []);

  React.useEffect(() => {
    void load().catch((e) =>
      setError(e instanceof Error ? e.message : "Failed"),
    );
  }, [load]);

  const runBackup = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/backups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          websiteId: websiteId || undefined,
          backupType,
          scope:
            backupType === "supabase_database" ? "supabase_database" : "website",
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message ?? "Backup failed");
      setNotice(body.notice ?? "Backup queued via n8n.");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Backup failed");
    } finally {
      setBusy(false);
    }
  };

  const verify = async (backupId: string) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/v1/backups/${backupId}/verify`, {
        method: "POST",
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message ?? "Verify failed");
      setNotice("Integrity verification queued.");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Verify failed");
    } finally {
      setBusy(false);
    }
  };

  const recover = async (backupId: string) => {
    setBusy(true);
    try {
      const res = await fetch("/api/v1/backups/recovery", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          backupId,
          environment: "disposable",
          notes: "Disposable restore drill",
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message ?? "Recovery failed");
      setNotice(body.notice ?? "Recovery queued.");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Recovery failed");
    } finally {
      setBusy(false);
    }
  };

  const saveSchedule = async () => {
    setBusy(true);
    try {
      const res = await fetch("/api/v1/backups/schedules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: scheduleName,
          websiteId: websiteId || null,
          backupTypes: [
            "website_json",
            "elementor_snapshot",
            "wordpress_database",
            "wordpress_files",
            "media_assets",
          ],
          cronExpression: cron,
          enabled: true,
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message ?? "Schedule failed");
      setNotice("Schedule saved. n8n cron must be activated for execution.");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Schedule failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Stack spacing={3}>
      <PageHeader
        title="Backups"
        description="Scheduled and on-demand backups with integrity checks and recovery history. Drive version history alone is not complete DR."
      />

      {error ? <ErrorState title="Backups error" description={error} /> : null}
      {notice ? <Alert severity="info">{notice}</Alert> : null}
      {retentionNotice ? (
        <Alert severity="warning">{retentionNotice}</Alert>
      ) : null}

      <SectionCard title="Run backup">
        <Stack direction={{ xs: "column", md: "row" }} spacing={2}>
          <FormControl sx={{ minWidth: 220 }}>
            <InputLabel id="backup-type">Type</InputLabel>
            <Select
              labelId="backup-type"
              label="Type"
              value={backupType}
              onChange={(e) => setBackupType(e.target.value)}
            >
              <MenuItem value="website_json">Website JSON</MenuItem>
              <MenuItem value="elementor_snapshot">Elementor snapshot</MenuItem>
              <MenuItem value="wordpress_database">WordPress database</MenuItem>
              <MenuItem value="wordpress_files">WordPress files</MenuItem>
              <MenuItem value="media_assets">Media assets</MenuItem>
              <MenuItem value="full_site">Full site</MenuItem>
              <MenuItem value="supabase_database">Supabase database</MenuItem>
            </Select>
          </FormControl>
          {backupType !== "supabase_database" ? (
            <FormControl sx={{ minWidth: 260 }}>
              <InputLabel id="website">Website</InputLabel>
              <Select
                labelId="website"
                label="Website"
                value={websiteId}
                onChange={(e) => setWebsiteId(e.target.value)}
              >
                {websites.map((w) => (
                  <MenuItem key={w.id} value={w.id}>
                    {w.name}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          ) : null}
          <Button variant="contained" disabled={busy} onClick={() => void runBackup()}>
            Queue backup
          </Button>
        </Stack>
      </SectionCard>

      <SectionCard title="Configurable schedules">
        <Stack direction={{ xs: "column", md: "row" }} spacing={2} sx={{ mb: 2 }}>
          <TextField
            label="Name"
            value={scheduleName}
            onChange={(e) => setScheduleName(e.target.value)}
            size="small"
          />
          <TextField
            label="Cron"
            value={cron}
            onChange={(e) => setCron(e.target.value)}
            size="small"
            helperText="UTC"
          />
          <Button variant="outlined" disabled={busy} onClick={() => void saveSchedule()}>
            Save schedule
          </Button>
        </Stack>
        {schedules.length === 0 ? (
          <EmptyState
            title="No schedules"
            description="Create a schedule; n8n executes when the workflow is activated."
          />
        ) : (
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Name</TableCell>
                <TableCell>Cron</TableCell>
                <TableCell>Types</TableCell>
                <TableCell>Storage</TableCell>
                <TableCell>Enabled</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {schedules.map((s) => (
                <TableRow key={s.id}>
                  <TableCell>{s.name}</TableCell>
                  <TableCell>{s.cron_expression}</TableCell>
                  <TableCell>{(s.backup_types ?? []).join(", ")}</TableCell>
                  <TableCell>{s.storage_target}</TableCell>
                  <TableCell>
                    <StatusChip
                      label={s.enabled ? "enabled" : "disabled"}
                      status={s.enabled ? "succeeded" : "cancelled"}
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </SectionCard>

      <SectionCard title="Backup status">
        {backups.length === 0 ? (
          <EmptyState
            title="No backups yet"
            description="Queue a backup or wait for a scheduled run."
          />
        ) : (
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Type</TableCell>
                <TableCell>Status</TableCell>
                <TableCell>Size</TableCell>
                <TableCell>Timestamp</TableCell>
                <TableCell>Integrity</TableCell>
                <TableCell>Storage</TableCell>
                <TableCell>Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {backups.map((b) => (
                <TableRow key={b.id}>
                  <TableCell>{b.backup_type}</TableCell>
                  <TableCell>
                    <StatusChip label={b.status} status={b.status} />
                  </TableCell>
                  <TableCell>{formatBytes(b.size_bytes)}</TableCell>
                  <TableCell>
                    {new Date(b.completed_at ?? b.created_at).toLocaleString()}
                  </TableCell>
                  <TableCell>{b.verification_status}</TableCell>
                  <TableCell>{b.independent_storage_status}</TableCell>
                  <TableCell>
                    <Stack direction="row" spacing={1}>
                      <Button size="small" onClick={() => void verify(b.id)}>
                        Verify
                      </Button>
                      <Button size="small" onClick={() => void recover(b.id)}>
                        Recover (disposable)
                      </Button>
                    </Stack>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </SectionCard>

      <SectionCard title="Recovery history">
        {recoveries.length === 0 ? (
          <Typography color="text.secondary">
            No recovery requests. Disposable restore drills stay unverified until
            an actual restore succeeds.
          </Typography>
        ) : (
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Backup</TableCell>
                <TableCell>Environment</TableCell>
                <TableCell>Status</TableCell>
                <TableCell>Verified</TableCell>
                <TableCell>Created</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {recoveries.map((r) => (
                <TableRow key={r.id}>
                  <TableCell sx={{ fontFamily: "monospace", fontSize: 12 }}>
                    {r.backup_id.slice(0, 8)}…
                  </TableCell>
                  <TableCell>{r.environment}</TableCell>
                  <TableCell>
                    <StatusChip label={r.status} status={r.status} />
                  </TableCell>
                  <TableCell>{r.restore_verified ? "yes" : "no"}</TableCell>
                  <TableCell>
                    {new Date(r.created_at).toLocaleString()}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </SectionCard>
    </Stack>
  );
}
