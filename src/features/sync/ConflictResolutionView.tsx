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

type ConflictRow = {
  id: string;
  website_id: string;
  status: string;
  base_version_id: string;
  current_version_id: string;
  conflicting_fields: Array<{
    componentId: string;
    fieldPath: string;
    baseValue?: unknown;
    currentValue?: unknown;
    proposedValue?: unknown;
  }>;
  proposed_patches: unknown[];
  created_at: string;
};

type FieldChoice = "manual" | "ai";

export function ConflictResolutionView() {
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [items, setItems] = React.useState<ConflictRow[]>([]);
  const [selectedId, setSelectedId] = React.useState("");
  const [choices, setChoices] = React.useState<Record<string, FieldChoice>>({});
  const [busy, setBusy] = React.useState(false);

  const selected = items.find((i) => i.id === selectedId) ?? null;

  const load = React.useCallback(async () => {
    setError(null);
    try {
      const res = await fetch("/api/v1/sync/conflicts?status=open");
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message ?? "Failed to load conflicts");
      setItems(body.items ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load");
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  React.useEffect(() => {
    if (!selected) {
      setChoices({});
      return;
    }
    const next: Record<string, FieldChoice> = {};
    for (const f of selected.conflicting_fields ?? []) {
      next[`${f.componentId}::${f.fieldPath}`] = "manual";
    }
    setChoices(next);
  }, [selected]);

  const resolve = async (
    resolution: "keep_manual" | "accept_ai" | "reject" | "mixed",
  ) => {
    if (!selectedId) return;
    setBusy(true);
    setError(null);
    try {
      const fieldResolutions =
        resolution === "mixed"
          ? Object.entries(choices).map(([key, choice]) => {
              const [componentId, ...rest] = key.split("::");
              return {
                componentId: componentId!,
                fieldPath: rest.join("::"),
                choice,
              };
            })
          : undefined;
      const res = await fetch(`/api/v1/sync/conflicts/${selectedId}/resolve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resolution, fieldResolutions }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message ?? "Resolve failed");
      setNotice(`Conflict ${resolution.replaceAll("_", " ")}.`);
      setSelectedId("");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Resolve failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Stack spacing={3}>
      <PageHeader
        title="Sync conflicts"
        description="Two-way AI ↔ Elementor sync for validated supported components only. Never silently overwrites manual edits. Universal Elementor compatibility is not claimed."
      />

      {error ? (
        <ErrorState title="Sync error" description={error} onRetry={() => void load()} />
      ) : null}
      {notice ? (
        <Alert severity="success" onClose={() => setNotice(null)}>
          {notice}
        </Alert>
      ) : null}

      <SectionCard title="Open conflicts">
        {items.length === 0 ? (
          <EmptyState
            title="No open conflicts"
            description="Concurrent AI and Elementor edits that overlap fields appear here."
          />
        ) : (
          <Stack spacing={1}>
            {items.map((c) => (
              <Box
                key={c.id}
                sx={{
                  display: "flex",
                  gap: 2,
                  alignItems: "center",
                  py: 1,
                  borderBottom: 1,
                  borderColor: "divider",
                  cursor: "pointer",
                }}
                onClick={() => setSelectedId(c.id)}
              >
                <StatusChip status={c.status} />
                <Typography variant="body2" sx={{ flex: 1 }}>
                  {(c.conflicting_fields ?? []).length} field(s) ·{" "}
                  {new Date(c.created_at).toLocaleString()}
                </Typography>
                <Button size="small" variant={selectedId === c.id ? "contained" : "outlined"}>
                  Review
                </Button>
              </Box>
            ))}
          </Stack>
        )}
      </SectionCard>

      {selected ? (
        <SectionCard title="Resolve conflict">
          <Stack spacing={2}>
            <Typography variant="body2" color="text.secondary">
              Base {selected.base_version_id.slice(0, 8)}… · Current{" "}
              {selected.current_version_id.slice(0, 8)}…
            </Typography>

            {(selected.conflicting_fields ?? []).map((f) => {
              const key = `${f.componentId}::${f.fieldPath}`;
              return (
                <Box
                  key={key}
                  sx={{
                    py: 1.5,
                    borderBottom: 1,
                    borderColor: "divider",
                  }}
                >
                  <Typography variant="subtitle2">
                    {f.componentId} · {f.fieldPath}
                  </Typography>
                  <Stack direction={{ xs: "column", md: "row" }} spacing={2} sx={{ mt: 1 }}>
                    <Typography variant="caption" sx={{ flex: 1 }}>
                      Manual: {JSON.stringify(f.currentValue)}
                    </Typography>
                    <Typography variant="caption" sx={{ flex: 1 }}>
                      Proposed AI: {JSON.stringify(f.proposedValue)}
                    </Typography>
                    <FormControl size="small" sx={{ minWidth: 160 }}>
                      <InputLabel id={`choice-${key}`}>Keep</InputLabel>
                      <Select
                        labelId={`choice-${key}`}
                        label="Keep"
                        value={choices[key] ?? "manual"}
                        onChange={(e) =>
                          setChoices((prev) => ({
                            ...prev,
                            [key]: e.target.value as FieldChoice,
                          }))
                        }
                      >
                        <MenuItem value="manual">Manual changes</MenuItem>
                        <MenuItem value="ai">AI changes</MenuItem>
                      </Select>
                    </FormControl>
                  </Stack>
                </Box>
              );
            })}

            <Stack direction={{ xs: "column", sm: "row" }} spacing={1} flexWrap="wrap">
              <Button
                disabled={busy}
                variant="contained"
                onClick={() => void resolve("keep_manual")}
              >
                Keep manual changes
              </Button>
              <Button
                disabled={busy}
                variant="outlined"
                onClick={() => void resolve("accept_ai")}
              >
                Accept proposed AI
              </Button>
              <Button
                disabled={busy}
                variant="outlined"
                onClick={() => void resolve("mixed")}
              >
                Resolve individual
              </Button>
              <Button
                disabled={busy}
                color="error"
                variant="text"
                onClick={() => void resolve("reject")}
              >
                Reject revision
              </Button>
            </Stack>
          </Stack>
        </SectionCard>
      ) : null}
    </Stack>
  );
}
