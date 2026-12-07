"use client";

import * as React from "react";
import {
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

export function PortalProgressView() {
  const [projects, setProjects] = React.useState<
    Array<{ id: string; name: string; status: string }>
  >([]);
  const [projectId, setProjectId] = React.useState("");
  const [bundle, setBundle] = React.useState<{
    project: { name: string; status: string };
    websites: Array<{ id: string; name: string; status: string }>;
    recentVersions: Array<{ id: string; version_number: number; created_at: string }>;
  } | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    void (async () => {
      try {
        const res = await fetch("/api/v1/portal/projects");
        const body = await res.json();
        if (!res.ok) throw new Error(body?.error?.message ?? "Failed");
        setProjects(body.items ?? []);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed");
      }
    })();
  }, []);

  const loadProgress = async (id: string) => {
    setProjectId(id);
    setError(null);
    try {
      const res = await fetch(`/api/v1/portal/projects/${id}/progress`);
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message ?? "Failed");
      setBundle(body);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed");
    }
  };

  return (
    <Stack spacing={3}>
      <PageHeader
        title="Project progress"
        description="A simple view of your project status, websites, and recent versions."
      />
      {error ? <ErrorState title="Progress error" description={error} /> : null}

      <SectionCard title="Project">
        <FormControl fullWidth size="small">
          <InputLabel id="proj">Project</InputLabel>
          <Select
            labelId="proj"
            label="Project"
            value={projectId}
            onChange={(e) => void loadProgress(String(e.target.value))}
          >
            {projects.map((p) => (
              <MenuItem key={p.id} value={p.id}>
                {p.name}
              </MenuItem>
            ))}
          </Select>
        </FormControl>
      </SectionCard>

      {bundle ? (
        <>
          <SectionCard title={bundle.project.name}>
            <StatusChip status={bundle.project.status} />
          </SectionCard>
          <SectionCard title="Websites">
            {!bundle.websites.length ? (
              <EmptyState title="No websites" description="Websites appear as work progresses." />
            ) : (
              <Stack spacing={1}>
                {bundle.websites.map((w) => (
                  <Stack key={w.id} direction="row" spacing={1} alignItems="center">
                    <Typography sx={{ flex: 1 }}>{w.name}</Typography>
                    <StatusChip status={w.status} />
                  </Stack>
                ))}
              </Stack>
            )}
          </SectionCard>
          <SectionCard title="Recent versions">
            {!bundle.recentVersions.length ? (
              <EmptyState title="No versions" description="Versions appear after generation." />
            ) : (
              <Stack spacing={1}>
                {bundle.recentVersions.map((v) => (
                  <Typography key={v.id} variant="body2">
                    v{v.version_number} · {new Date(v.created_at).toLocaleString()}
                  </Typography>
                ))}
              </Stack>
            )}
          </SectionCard>
        </>
      ) : null}
    </Stack>
  );
}
