"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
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
  Tab,
  Tabs,
  TextField,
  Typography,
} from "@mui/material";
import {
  DataTable,
  ErrorState,
  FileUpload,
  PageHeader,
  SearchInput,
  SectionCard,
  StatusChip,
} from "@/components/ui";

type MeetingRow = {
  id: string;
  title: string;
  source: string;
  client_id: string | null;
  meeting_at: string | null;
  transcript_status: string;
  processing_status: string;
  external_meeting_id: string | null;
  join_url: string | null;
  start_url: string | null;
  link_status: string;
  auto_fetch_status: string;
};

type TranscriptRow = {
  id: string;
  file_name: string | null;
  status: string;
  processing_status: string;
  match_confidence: string | null;
  extracted_text_preview: string | null;
  original_preserved: boolean;
  content_hash: string | null;
  created_at: string;
};

type ReviewRow = {
  id: string;
  kind: string;
  title: string | null;
  reason: string;
  provider: string | null;
  status: string;
};

type IntegrationRow = {
  key: string;
  provider: string;
  displayName: string;
  status: string;
  alwaysAvailable: boolean;
  note: string;
};

type ClientOption = { id: string; email: string; display_name: string | null };

type ProviderOption = "manual" | "google_meet" | "zoom" | "teams";

export function MeetingsManagerView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [tab, setTab] = React.useState(0);
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);

  const [meetings, setMeetings] = React.useState<MeetingRow[]>([]);
  const [meetingTotal, setMeetingTotal] = React.useState(0);
  const [meetingQuery, setMeetingQuery] = React.useState("");
  const [unassignedOnly, setUnassignedOnly] = React.useState(false);
  const [meetingPagination, setMeetingPagination] =
    React.useState<GridPaginationModel>({ page: 0, pageSize: 10 });

  const [transcripts, setTranscripts] = React.useState<TranscriptRow[]>([]);
  const [preview, setPreview] = React.useState<TranscriptRow | null>(null);

  const [queue, setQueue] = React.useState<ReviewRow[]>([]);
  const [integrations, setIntegrations] = React.useState<IntegrationRow[]>([]);
  const [clients, setClients] = React.useState<ClientOption[]>([]);
  const [uploadClientId, setUploadClientId] = React.useState("");
  const [uploadMeetingId, setUploadMeetingId] = React.useState("");
  const [resolveClientId, setResolveClientId] = React.useState("");
  const [resolveItemId, setResolveItemId] = React.useState<string | null>(null);

  const [createOpen, setCreateOpen] = React.useState(false);
  const [creating, setCreating] = React.useState(false);
  const [createTitle, setCreateTitle] = React.useState("");
  const [createClientId, setCreateClientId] = React.useState("");
  const [createProvider, setCreateProvider] =
    React.useState<ProviderOption>("manual");
  const [createMeetingAt, setCreateMeetingAt] = React.useState("");
  const [createParticipants, setCreateParticipants] = React.useState("");
  const [createExternalId, setCreateExternalId] = React.useState("");

  const loadMeetings = React.useCallback(async () => {
    const params = new URLSearchParams({
      q: meetingQuery,
      page: String(meetingPagination.page + 1),
      pageSize: String(meetingPagination.pageSize),
      ...(unassignedOnly ? { unassignedOnly: "true" } : {}),
    });
    const res = await fetch(`/api/v1/meetings?${params}`, {
      credentials: "same-origin",
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error?.message ?? "Meetings failed");
    setMeetings(body.items ?? []);
    setMeetingTotal(body.total ?? 0);
  }, [meetingQuery, meetingPagination, unassignedOnly]);

  const loadTranscripts = React.useCallback(async () => {
    const res = await fetch("/api/v1/transcripts?page=1&pageSize=50", {
      credentials: "same-origin",
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error?.message ?? "Transcripts failed");
    setTranscripts(body.items ?? []);
  }, []);

  const loadQueue = React.useCallback(async () => {
    const res = await fetch("/api/v1/manual-review?status=open", {
      credentials: "same-origin",
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error?.message ?? "Queue failed");
    setQueue(body.items ?? []);
  }, []);

  const loadIntegrations = React.useCallback(async () => {
    const res = await fetch("/api/v1/integrations/transcripts", {
      credentials: "same-origin",
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error?.message ?? "Integrations failed");
    setIntegrations(body.integrations ?? []);
  }, []);

  const loadClients = React.useCallback(async () => {
    const res = await fetch("/api/v1/clients?page=1&pageSize=100", {
      credentials: "same-origin",
    });
    const body = await res.json();
    if (!res.ok) return;
    setClients(
      (body.items ?? []).map(
        (c: { id: string; email: string; display_name: string | null }) => ({
          id: c.id,
          email: c.email,
          display_name: c.display_name,
        }),
      ),
    );
  }, []);

  const refresh = React.useCallback(async () => {
    setError(null);
    try {
      await Promise.all([
        loadMeetings(),
        loadTranscripts(),
        loadQueue(),
        loadIntegrations(),
        loadClients(),
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Load failed");
    }
  }, [loadMeetings, loadTranscripts, loadQueue, loadIntegrations, loadClients]);

  React.useEffect(() => {
    void refresh();
  }, [refresh]);

  React.useEffect(() => {
    if (searchParams.get("new") === "1") {
      setCreateOpen(true);
      router.replace("/meetings", { scroll: false });
    }
  }, [searchParams, router]);

  function resetCreateForm() {
    setCreateTitle("");
    setCreateClientId("");
    setCreateProvider("manual");
    setCreateMeetingAt("");
    setCreateParticipants("");
    setCreateExternalId("");
  }

  async function submitCreateMeeting() {
    const title = createTitle.trim();
    if (!title) {
      setError("Meeting title is required.");
      return;
    }
    setCreating(true);
    setError(null);
    try {
      const participants = createParticipants
        .split(/[,;\n]+/)
        .map((part) => part.trim())
        .filter(Boolean)
        .map((email) => ({ email }));

      const meetingAt = createMeetingAt
        ? new Date(createMeetingAt).toISOString()
        : null;

      const res = await fetch("/api/v1/meetings", {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          title,
          clientId: createClientId || null,
          provider: createProvider,
          meetingAt,
          externalMeetingId: createExternalId.trim() || null,
          participants,
        }),
      });
      const body = await res.json();
      if (!res.ok) {
        throw new Error(body.error?.message ?? "Failed to create meeting");
      }

      const meeting = body.meeting as MeetingRow;
      setCreateOpen(false);
      resetCreateForm();
      setUploadMeetingId(meeting.id);
      setUploadClientId(meeting.client_id ?? createClientId);
      setTab(0);
      const linkNote =
        meeting.source === "manual" || meeting.source === "teams"
          ? " Upload a transcript to save it to Drive."
          : meeting.link_status === "ready" && meeting.join_url
            ? ` Join link ready.`
            : meeting.link_status === "not_configured" ||
                meeting.link_status === "pending"
              ? ` Provider link status: ${meeting.link_status} (live create still gated until verified).`
              : ` Provider link status: ${meeting.link_status}.`;
      setNotice(
        meeting.client_id
          ? `Meeting created.${linkNote} With this client, fetched/uploaded transcripts save to Drive meeting_transcripts.`
          : `Meeting created without a client.${linkNote} Assign a client before Drive can store the original.`,
      );
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create meeting");
    } finally {
      setCreating(false);
    }
  }

  async function uploadTranscript(files: FileList | null) {
    if (!files?.length) return;
    const file = files[0]!;
    const form = new FormData();
    form.set("file", file);
    if (uploadClientId) form.set("clientId", uploadClientId);
    if (uploadMeetingId) form.set("meetingId", uploadMeetingId);
    form.set("meetingTitle", file.name);
    const res = await fetch("/api/v1/transcripts/upload", {
      method: "POST",
      credentials: "same-origin",
      body: form,
    });
    const body = await res.json();
    if (!res.ok) {
      setError(body.error?.message ?? "Upload failed");
      return;
    }
    const driveStatus = body.driveUpload?.status as string | undefined;
    const driveNote =
      !uploadClientId
        ? " No Drive save yet — select a client so the original can go to meeting_transcripts."
        : driveStatus === "not_configured"
          ? " Drive upload queued (n8n Drive not_configured)."
          : driveStatus
            ? ` Drive save: ${driveStatus}.`
            : " Drive save attempted for this client.";
    setNotice(
      body.duplicate
        ? "Duplicate transcript detected — original preserved."
        : body.needsReview
          ? `Uploaded — sent to manual assignment queue.${driveNote}`
          : `Transcript uploaded.${driveNote}`,
    );
    await refresh();
  }

  async function resolveQueueItem() {
    if (!resolveItemId || !resolveClientId) return;
    const res = await fetch(`/api/v1/manual-review/${resolveItemId}/resolve`, {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ clientId: resolveClientId }),
    });
    const body = await res.json();
    if (!res.ok) {
      setError(body.error?.message ?? "Resolve failed");
      return;
    }
    setResolveItemId(null);
    setResolveClientId("");
    setNotice("Review item assigned.");
    await refresh();
  }

  async function createProviderLink(meetingId: string) {
    setError(null);
    const res = await fetch(`/api/v1/meetings/${meetingId}/create-link`, {
      method: "POST",
      credentials: "same-origin",
    });
    const body = await res.json();
    if (!res.ok) {
      setError(body.error?.message ?? "Create link failed");
      return;
    }
    setNotice(
      `Link request sent. Status: ${body.meeting?.link_status ?? "pending"}`,
    );
    await refresh();

    // n8n creates the link async; poll until ready/failed (or timeout).
    for (let i = 0; i < 8; i += 1) {
      await new Promise((r) => setTimeout(r, 1500));
      const check = await fetch(`/api/v1/meetings/${meetingId}`, {
        credentials: "same-origin",
      });
      const checkBody = await check.json();
      const meeting = checkBody.meeting as MeetingRow | undefined;
      if (!check.ok || !meeting) continue;
      if (
        meeting.link_status === "ready" ||
        meeting.link_status === "failed" ||
        meeting.link_status === "not_configured"
      ) {
        setNotice(
          meeting.link_status === "ready" && meeting.join_url
            ? "Meet/Zoom join link is ready."
            : `Link status: ${meeting.link_status}`,
        );
        await refresh();
        return;
      }
    }
    setNotice("Link still pending — refresh in a few seconds.");
    await refresh();
  }

  function openTranscriptUpload(meeting: MeetingRow, message?: string) {
    setUploadMeetingId(meeting.id);
    setUploadClientId(meeting.client_id ?? "");
    setTab(1);
    setNotice(
      message ??
        (meeting.client_id
          ? "Auto-fetch is gated. Upload the transcript file — with this client selected it saves to Drive meeting_transcripts."
          : "Auto-fetch is gated. Select a client, then upload the transcript so it can save to Drive meeting_transcripts."),
    );
  }

  async function fetchProviderTranscript(meetingId: string) {
    setError(null);
    const current = meetings.find((m) => m.id === meetingId);

    // Google Meet MVP: notes from Drive "Google Meet" → design concept (not paid transcripts).
    if (current?.source === "google_meet") {
      if (!current.client_id) {
        setError("Assign a client before fetching Meet notes for a design concept.");
        return;
      }
      const res = await fetch(
        `/api/v1/meetings/${meetingId}/fetch-notes-design`,
        { method: "POST", credentials: "same-origin" },
      );
      const body = await res.json();
      if (!res.ok) {
        setError(body.error?.message ?? "Fetch Meet notes / design failed");
        return;
      }
      setNotice(
        body.reason ??
          "Meet notes → design concept started. Open Design Review when ready.",
      );
      await refresh();
      return;
    }

    if (
      current &&
      (current.auto_fetch_status === "not_configured" ||
        current.auto_fetch_status === "unavailable")
    ) {
      openTranscriptUpload(
        current,
        current.auto_fetch_status === "unavailable"
          ? "No provider transcript yet. Upload manually with a client selected to save to Drive meeting_transcripts."
          : undefined,
      );
      return;
    }

    const res = await fetch(`/api/v1/meetings/${meetingId}/fetch-transcript`, {
      method: "POST",
      credentials: "same-origin",
    });
    const body = await res.json();
    if (!res.ok) {
      setError(body.error?.message ?? "Fetch transcript failed");
      return;
    }
    setNotice(body.reason ?? "Transcript fetch requested.");
    await refresh();

    for (let i = 0; i < 10; i += 1) {
      await new Promise((r) => setTimeout(r, 1500));
      const check = await fetch(`/api/v1/meetings/${meetingId}`, {
        credentials: "same-origin",
      });
      const checkBody = await check.json();
      const meeting = checkBody.meeting as MeetingRow | undefined;
      if (!check.ok || !meeting) continue;
      if (
        meeting.auto_fetch_status === "succeeded" ||
        meeting.auto_fetch_status === "failed" ||
        meeting.auto_fetch_status === "not_configured" ||
        meeting.auto_fetch_status === "unavailable"
      ) {
        if (
          meeting.auto_fetch_status === "not_configured" ||
          meeting.auto_fetch_status === "unavailable"
        ) {
          openTranscriptUpload(
            meeting,
            meeting.auto_fetch_status === "unavailable"
              ? "No Meet transcript Doc found yet. Upload manually with a client selected to save to Drive meeting_transcripts."
              : "Fetch is still blocked on purpose until a live Meet retrieval + consent. Upload with a client selected to save to Drive meeting_transcripts.",
          );
          await refresh();
          return;
        }
        setNotice(
          meeting.auto_fetch_status === "succeeded"
            ? "Transcript fetched."
            : `Auto fetch status: ${meeting.auto_fetch_status}`,
        );
        await refresh();
        return;
      }
    }
    setNotice("Fetch still pending — refresh in a few seconds.");
    await refresh();
  }

  const meetingColumns: GridColDef[] = [
    { field: "title", headerName: "Title", flex: 1, minWidth: 160 },
    { field: "source", headerName: "Provider", width: 110 },
    {
      field: "client_id",
      headerName: "Client",
      width: 120,
      valueGetter: (_v, row) => row.client_id ?? "unassigned",
    },
    {
      field: "meeting_at",
      headerName: "Meeting date",
      width: 150,
      valueGetter: (_v, row) =>
        row.meeting_at ? new Date(row.meeting_at).toLocaleString() : "—",
    },
    {
      field: "link_status",
      headerName: "Link",
      width: 120,
      renderCell: (p) => <StatusChip status={String(p.value || "none")} />,
    },
    {
      field: "join_url",
      headerName: "Join",
      width: 100,
      sortable: false,
      renderCell: (params) => {
        const url = (params.row as MeetingRow).join_url;
        if (!url) return "—";
        return (
          <Button
            size="small"
            href={url}
            target="_blank"
            rel="noopener noreferrer"
          >
            Open
          </Button>
        );
      },
    },
    {
      field: "auto_fetch_status",
      headerName: "Auto fetch",
      width: 120,
      renderCell: (p) => <StatusChip status={String(p.value || "idle")} />,
    },
    {
      field: "actions",
      headerName: "Actions",
      width: 320,
      sortable: false,
      renderCell: (params) => {
        const row = params.row as MeetingRow;
        const providerOk =
          row.source === "zoom" || row.source === "google_meet";
        return (
          <Stack direction="row" spacing={0.5}>
            {providerOk ? (
              <>
                <Button
                  size="small"
                  onClick={() => void createProviderLink(row.id)}
                >
                  Create link
                </Button>
                <Button
                  size="small"
                  onClick={() => void fetchProviderTranscript(row.id)}
                >
                  {row.source === "google_meet"
                    ? "Fetch notes & design"
                    : "Fetch transcript"}
                </Button>
              </>
            ) : null}
            <Button size="small" onClick={() => openTranscriptUpload(row)}>
              Upload
            </Button>
          </Stack>
        );
      },
    },
  ];

  const transcriptColumns: GridColDef[] = [
    {
      field: "file_name",
      headerName: "File",
      flex: 1,
      minWidth: 160,
      valueGetter: (_v, row) => row.file_name || row.id,
    },
    {
      field: "processing_status",
      headerName: "Processing",
      width: 130,
      renderCell: (p) => <StatusChip status={String(p.value)} />,
    },
    {
      field: "status",
      headerName: "Status",
      width: 120,
      renderCell: (p) => <StatusChip status={String(p.value)} />,
    },
    { field: "match_confidence", headerName: "Match", width: 120 },
    {
      field: "actions",
      headerName: "Preview",
      width: 120,
      sortable: false,
      renderCell: (params) => (
        <Button size="small" onClick={() => setPreview(params.row as TranscriptRow)}>
          Open
        </Button>
      ),
    },
  ];

  const queueColumns: GridColDef[] = [
    { field: "kind", headerName: "Kind", width: 160 },
    { field: "title", headerName: "Title", flex: 1, minWidth: 160 },
    { field: "provider", headerName: "Provider", width: 120 },
    { field: "reason", headerName: "Reason", flex: 1, minWidth: 200 },
    {
      field: "actions",
      headerName: "Assign",
      width: 120,
      sortable: false,
      renderCell: (params) => (
        <Button
          size="small"
          onClick={() => setResolveItemId(String((params.row as ReviewRow).id))}
        >
          Assign
        </Button>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Meetings & transcripts"
        description="Create a Zoom/Meet meeting with a client so transcripts can save to Drive meeting_transcripts. After the meeting, auto-fetch (when enabled) or Fetch retries provider retrieval; Upload always works as a fallback. Without a client, transcripts stay in review until assigned."
        actions={
          <Button variant="contained" onClick={() => setCreateOpen(true)}>
            New meeting
          </Button>
        }
      />

      {notice ? (
        <Alert severity="info" sx={{ mb: 2 }} onClose={() => setNotice(null)}>
          {notice}
        </Alert>
      ) : null}
      {error ? (
        <ErrorState title="Meetings error" description={error} onRetry={() => void refresh()} />
      ) : null}

      <Tabs
        value={tab}
        onChange={(_e, v: number) => setTab(v)}
        variant="scrollable"
        allowScrollButtonsMobile
        sx={{ mb: 2, borderBottom: 1, borderColor: "divider" }}
      >
        <Tab label="Meeting history" />
        <Tab label="Transcript upload" />
        <Tab label="Processing / preview" />
        <Tab label="Unassigned queue" />
        <Tab label="Integrations" />
      </Tabs>

      {tab === 0 ? (
        <SectionCard
          title="Meeting history"
          subheader={`${meetingTotal} meetings`}
          action={
            <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
              <SearchInput
                value={meetingQuery}
                onChange={(v) => {
                  setMeetingQuery(v);
                  setMeetingPagination((p) => ({ ...p, page: 0 }));
                }}
                placeholder="Search title"
                label="Search"
              />
              <Button
                variant={unassignedOnly ? "contained" : "outlined"}
                onClick={() => {
                  setUnassignedOnly((v) => !v);
                  setMeetingPagination((p) => ({ ...p, page: 0 }));
                }}
              >
                Unassigned only
              </Button>
              <Button variant="contained" onClick={() => setCreateOpen(true)}>
                New meeting
              </Button>
            </Stack>
          }
        >
          <DataTable
            rows={meetings}
            columns={meetingColumns}
            rowCount={meetingTotal}
            paginationMode="server"
            paginationModel={meetingPagination}
            onPaginationModelChange={setMeetingPagination}
            pageSize={meetingPagination.pageSize}
          />
        </SectionCard>
      ) : null}

      {tab === 1 ? (
        <Stack spacing={2}>
          <SectionCard title="Manual transcript upload">
            <Stack spacing={2}>
              <FormControl size="small" sx={{ maxWidth: 360 }}>
                <InputLabel id="upload-client">Client (required for Drive)</InputLabel>
                <Select
                  labelId="upload-client"
                  label="Client (required for Drive)"
                  value={uploadClientId}
                  onChange={(e) => setUploadClientId(String(e.target.value))}
                >
                  <MenuItem value="">Unassigned / match later</MenuItem>
                  {clients.map((c) => (
                    <MenuItem key={c.id} value={c.id}>
                      {c.display_name || c.email}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
              <FormControl size="small" sx={{ maxWidth: 360 }}>
                <InputLabel id="upload-meeting">Meeting (optional)</InputLabel>
                <Select
                  labelId="upload-meeting"
                  label="Meeting (optional)"
                  value={uploadMeetingId}
                  onChange={(e) => setUploadMeetingId(String(e.target.value))}
                >
                  <MenuItem value="">No linked meeting</MenuItem>
                  {meetings.map((m) => (
                    <MenuItem key={m.id} value={m.id}>
                      {m.title}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
              <Typography variant="body2" color="text.secondary">
                Supported: txt, md, vtt, srt, docx, pdf (max 25MB). Select a client to
                auto-save the original into Drive <code>meeting_transcripts</code>.
                Client identity is never inferred from meeting title alone.
              </Typography>
              <FileUpload
                label="Upload transcript"
                helperText="Original is preserved; duplicates are rejected by content hash."
                onSelect={(files) => void uploadTranscript(files)}
              />
            </Stack>
          </SectionCard>
        </Stack>
      ) : null}

      {tab === 2 ? (
        <SectionCard title="Transcript processing status">
          <DataTable rows={transcripts} columns={transcriptColumns} pageSize={10} />
        </SectionCard>
      ) : null}

      {tab === 3 ? (
        <SectionCard title="Unassigned meetings / transcripts" subheader="Manual assignment queue">
          <DataTable rows={queue} columns={queueColumns} pageSize={10} />
        </SectionCard>
      ) : null}

      {tab === 4 ? (
        <SectionCard title="Integration availability">
          <Stack spacing={1.5}>
            {integrations.map((row) => (
              <Box
                key={row.key}
                sx={{ py: 1.5, borderBottom: 1, borderColor: "divider" }}
              >
                <Stack direction="row" spacing={1} alignItems="center">
                  <Typography variant="subtitle1">{row.displayName}</Typography>
                  <StatusChip status={row.status} />
                  {row.alwaysAvailable ? (
                    <StatusChip status="ready" label="always available" />
                  ) : null}
                </Stack>
                <Typography variant="body2" color="text.secondary">
                  {row.note}
                </Typography>
              </Box>
            ))}
          </Stack>
        </SectionCard>
      ) : null}

      <Dialog
        open={Boolean(preview)}
        onClose={() => setPreview(null)}
        fullWidth
        maxWidth="md"
      >
        <DialogTitle>Transcript preview</DialogTitle>
        <DialogContent>
          <Stack spacing={1}>
            <Typography variant="body2">
              File: {preview?.file_name} · Processing: {preview?.processing_status}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Original preserved: {preview?.original_preserved ? "yes" : "no"} · Hash:{" "}
              {preview?.content_hash?.slice(0, 12) ?? "—"}…
            </Typography>
            <Box
              component="pre"
              sx={{
                p: 2,
                bgcolor: "action.hover",
                borderRadius: 1,
                whiteSpace: "pre-wrap",
                maxHeight: 360,
                overflow: "auto",
              }}
            >
              {preview?.extracted_text_preview || "No extracted preview yet."}
            </Box>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setPreview(null)}>Close</Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={createOpen}
        onClose={() => {
          if (!creating) {
            setCreateOpen(false);
            resetCreateForm();
          }
        }}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle>New meeting</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <TextField
              label="Title"
              required
              fullWidth
              size="small"
              value={createTitle}
              onChange={(e) => setCreateTitle(e.target.value)}
            />
            <FormControl fullWidth size="small">
              <InputLabel id="create-client">Client</InputLabel>
              <Select
                labelId="create-client"
                label="Client"
                value={createClientId}
                onChange={(e) => setCreateClientId(String(e.target.value))}
              >
                <MenuItem value="">Assign later</MenuItem>
                {clients.map((c) => (
                  <MenuItem key={c.id} value={c.id}>
                    {c.display_name || c.email}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <FormControl fullWidth size="small">
              <InputLabel id="create-provider">Provider</InputLabel>
              <Select
                labelId="create-provider"
                label="Provider"
                value={createProvider}
                onChange={(e) =>
                  setCreateProvider(e.target.value as ProviderOption)
                }
              >
                <MenuItem value="manual">Manual / other</MenuItem>
                <MenuItem value="google_meet">Google Meet</MenuItem>
                <MenuItem value="zoom">Zoom</MenuItem>
                <MenuItem value="teams">Microsoft Teams</MenuItem>
              </Select>
            </FormControl>
            <TextField
              label="Meeting date & time"
              type="datetime-local"
              fullWidth
              size="small"
              value={createMeetingAt}
              onChange={(e) => setCreateMeetingAt(e.target.value)}
              InputLabelProps={{ shrink: true }}
            />
            <TextField
              label="Participant emails (optional)"
              fullWidth
              size="small"
              multiline
              minRows={2}
              value={createParticipants}
              onChange={(e) => setCreateParticipants(e.target.value)}
              helperText="Comma-separated. Used for client matching only — never the meeting title."
            />
            <TextField
              label="External meeting ID (optional)"
              fullWidth
              size="small"
              value={createExternalId}
              onChange={(e) => setCreateExternalId(e.target.value)}
              helperText="Optional if you already have a Meet/Zoom ID. Otherwise Create link will request one from n8n."
            />
            <Typography variant="body2" color="text.secondary">
              Zoom/Meet auto-create and auto-fetch remain gated until a live
              verification succeeds. Manual transcript upload to Drive always works
              when a client is selected.
            </Typography>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button
            disabled={creating}
            onClick={() => {
              setCreateOpen(false);
              resetCreateForm();
            }}
          >
            Cancel
          </Button>
          <Button
            variant="contained"
            disabled={creating || !createTitle.trim()}
            onClick={() => void submitCreateMeeting()}
          >
            {creating ? "Creating…" : "Create meeting"}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={Boolean(resolveItemId)}
        onClose={() => setResolveItemId(null)}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle>Assign client</DialogTitle>
        <DialogContent>
          <FormControl fullWidth size="small" sx={{ mt: 1 }}>
            <InputLabel id="resolve-client">Client</InputLabel>
            <Select
              labelId="resolve-client"
              label="Client"
              value={resolveClientId}
              onChange={(e) => setResolveClientId(String(e.target.value))}
            >
              {clients.map((c) => (
                <MenuItem key={c.id} value={c.id}>
                  {c.display_name || c.email}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setResolveItemId(null)}>Cancel</Button>
          <Button
            variant="contained"
            disabled={!resolveClientId}
            onClick={() => void resolveQueueItem()}
          >
            Assign
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
