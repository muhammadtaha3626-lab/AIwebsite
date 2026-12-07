"use client";

import * as React from "react";
import Link from "next/link";
import {
  Alert,
  Box,
  Button,
  Stack,
  Tab,
  Tabs,
  TextField,
  Typography,
} from "@mui/material";
import {
  ConfirmDialog,
  EmptyState,
  ErrorState,
  LoadingSkeleton,
  PageHeader,
  SectionCard,
  StatusChip,
} from "@/components/ui";
import { ClientFormDialog } from "./ClientFormDialog";
import {
  archiveClient,
  createProject,
  fetchClientProfile,
  updateClient,
} from "./api";
import type { ClientRecord } from "./types";

type TabKey =
  | "overview"
  | "projects"
  | "meetings"
  | "files"
  | "requirements"
  | "websites"
  | "versions"
  | "feedback"
  | "approvals"
  | "activity";

const TABS: Array<{ key: TabKey; label: string }> = [
  { key: "overview", label: "Overview" },
  { key: "projects", label: "Projects" },
  { key: "meetings", label: "Meetings" },
  { key: "files", label: "Files" },
  { key: "requirements", label: "Requirements" },
  { key: "websites", label: "Websites" },
  { key: "versions", label: "Versions" },
  { key: "feedback", label: "Feedback" },
  { key: "approvals", label: "Approvals" },
  { key: "activity", label: "Activity" },
];

type ProfileBundle = {
  client: ClientRecord;
  projects: Array<{ id: string; name: string; status: string; created_at: string }>;
  meetings: Array<Record<string, unknown>>;
  files: Array<Record<string, unknown>>;
  requirements: Array<Record<string, unknown>>;
  websites: Array<Record<string, unknown>>;
  versions: Array<Record<string, unknown>>;
  feedback: Array<Record<string, unknown>>;
  approvals: Array<Record<string, unknown>>;
  emailHistory: Array<{
    id: string;
    old_email: string;
    new_email: string;
    changed_at: string;
  }>;
  activity: Array<{
    id: string;
    kind: string;
    occurredAt: string;
    title: string;
    detail?: string;
  }>;
};

function SimpleList({
  emptyTitle,
  rows,
  primaryKey,
  secondaryKey,
}: {
  emptyTitle: string;
  rows: Array<Record<string, unknown>>;
  primaryKey: string;
  secondaryKey?: string;
}) {
  if (rows.length === 0) {
    return <EmptyState title={emptyTitle} description="No records yet." />;
  }
  return (
    <Stack spacing={1}>
      {rows.map((row) => (
        <Box
          key={String(row.id)}
          sx={{
            py: 1,
            borderBottom: 1,
            borderColor: "divider",
          }}
        >
          <Typography variant="body1">
            {String(row[primaryKey] ?? row.id)}
          </Typography>
          {secondaryKey ? (
            <Typography variant="body2" color="text.secondary">
              {String(row[secondaryKey] ?? "")}
            </Typography>
          ) : null}
        </Box>
      ))}
    </Stack>
  );
}

export function ClientProfileView({ clientId }: { clientId: string }) {
  const [tab, setTab] = React.useState<TabKey>("overview");
  const [profile, setProfile] = React.useState<ProfileBundle | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [editOpen, setEditOpen] = React.useState(false);
  const [archiveOpen, setArchiveOpen] = React.useState(false);
  const [projectName, setProjectName] = React.useState("");
  const [notice, setNotice] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = (await fetchClientProfile(clientId)) as ProfileBundle;
      setProfile(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load profile");
    } finally {
      setLoading(false);
    }
  }, [clientId]);

  React.useEffect(() => {
    void load();
  }, [load]);

  if (loading) {
    return <LoadingSkeleton />;
  }
  if (error || !profile) {
    return (
      <ErrorState
        title="Could not load client"
        description={error ?? "Client not found"}
        onRetry={() => void load()}
      />
    );
  }

  const client = profile.client;

  return (
    <>
      <PageHeader
        title={client.display_name || client.email}
        description={`Permanent ID: ${client.id}`}
        actions={
          <Stack direction="row" spacing={1}>
            <Button component={Link} href="/clients" variant="outlined">
              Back
            </Button>
            <Button variant="outlined" onClick={() => setEditOpen(true)}>
              Edit
            </Button>
            <Button
              color="warning"
              variant="outlined"
              disabled={client.status === "archived"}
              onClick={() => setArchiveOpen(true)}
            >
              Archive
            </Button>
          </Stack>
        }
      />

      {notice ? (
        <Alert severity="info" sx={{ mb: 2 }} onClose={() => setNotice(null)}>
          {notice}
        </Alert>
      ) : null}

      <Stack direction="row" spacing={1} sx={{ mb: 2 }} flexWrap="wrap" useFlexGap>
        <StatusChip status={client.status} />
        <StatusChip
          status={client.provisioning_status}
          label={`provisioning: ${client.provisioning_status}`}
        />
      </Stack>

      <Tabs
        value={tab}
        onChange={(_e, value: TabKey) => setTab(value)}
        variant="scrollable"
        allowScrollButtonsMobile
        sx={{ mb: 2, borderBottom: 1, borderColor: "divider" }}
      >
        {TABS.map((item) => (
          <Tab key={item.key} value={item.key} label={item.label} />
        ))}
      </Tabs>

      {tab === "overview" ? (
        <Stack spacing={2}>
          <SectionCard title="Overview">
            <Stack spacing={1}>
              <Typography>Email: {client.email}</Typography>
              <Typography>
                Drive folder: {client.google_drive_folder_id ?? "not_configured"}
              </Typography>
              <Typography>Created: {new Date(client.created_at).toLocaleString()}</Typography>
              <Typography>Updated: {new Date(client.updated_at).toLocaleString()}</Typography>
            </Stack>
          </SectionCard>
          <SectionCard title="Email change history">
            {profile.emailHistory.length === 0 ? (
              <EmptyState title="No email changes" description="History is append-only when email updates." />
            ) : (
              <Stack spacing={1}>
                {profile.emailHistory.map((item) => (
                  <Typography key={item.id} variant="body2">
                    {new Date(item.changed_at).toLocaleString()}: {item.old_email} →{" "}
                    {item.new_email}
                  </Typography>
                ))}
              </Stack>
            )}
          </SectionCard>
        </Stack>
      ) : null}

      {tab === "projects" ? (
        <SectionCard title="Projects">
          <Stack spacing={2}>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
              <TextField
                size="small"
                label="New project name"
                value={projectName}
                onChange={(e) => setProjectName(e.target.value)}
                fullWidth
              />
              <Button
                variant="contained"
                disabled={!projectName.trim()}
                onClick={() => {
                  void createProject(clientId, projectName.trim())
                    .then(async () => {
                      setProjectName("");
                      setNotice("Project created.");
                      await load();
                    })
                    .catch((err: unknown) =>
                      setError(err instanceof Error ? err.message : "Create failed"),
                    );
                }}
              >
                Add project
              </Button>
            </Stack>
            <SimpleList
              emptyTitle="No projects"
              rows={profile.projects as Array<Record<string, unknown>>}
              primaryKey="name"
              secondaryKey="status"
            />
          </Stack>
        </SectionCard>
      ) : null}

      {tab === "meetings" ? (
        <SectionCard title="Meetings">
          <SimpleList emptyTitle="No meetings" rows={profile.meetings} primaryKey="title" secondaryKey="status" />
        </SectionCard>
      ) : null}
      {tab === "files" ? (
        <SectionCard title="Files">
          <SimpleList emptyTitle="No files" rows={profile.files} primaryKey="file_name" secondaryKey="scan_status" />
        </SectionCard>
      ) : null}
      {tab === "requirements" ? (
        <SectionCard title="Requirements">
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
            Open the requirement review workspace to compare proposals, conflicts,
            and approve or reject changes.{" "}
            <Link href="/requirements">Go to requirement review</Link>
          </Typography>
          <SimpleList
            emptyTitle="No requirement versions"
            rows={profile.requirements}
            primaryKey="version_number"
            secondaryKey="status"
          />
        </SectionCard>
      ) : null}
      {tab === "websites" ? (
        <SectionCard title="Websites">
          <SimpleList emptyTitle="No websites" rows={profile.websites} primaryKey="name" secondaryKey="status" />
        </SectionCard>
      ) : null}
      {tab === "versions" ? (
        <SectionCard title="Versions">
          <SimpleList
            emptyTitle="No website versions"
            rows={profile.versions}
            primaryKey="version_number"
            secondaryKey="content_hash"
          />
        </SectionCard>
      ) : null}
      {tab === "feedback" ? (
        <SectionCard title="Feedback">
          <SimpleList emptyTitle="No feedback" rows={profile.feedback} primaryKey="body" secondaryKey="created_at" />
        </SectionCard>
      ) : null}
      {tab === "approvals" ? (
        <SectionCard title="Approvals">
          <SimpleList emptyTitle="No approvals" rows={profile.approvals} primaryKey="scope" secondaryKey="status" />
        </SectionCard>
      ) : null}
      {tab === "activity" ? (
        <SectionCard title="Activity timeline">
          {profile.activity.length === 0 ? (
            <EmptyState title="No activity" description="Audits, email changes, and workflows appear here." />
          ) : (
            <Stack spacing={1}>
              {profile.activity.map((item) => (
                <Box key={item.id} sx={{ py: 1, borderBottom: 1, borderColor: "divider" }}>
                  <Typography variant="subtitle2">
                    {item.title} · {item.kind}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    {new Date(item.occurredAt).toLocaleString()}
                    {item.detail ? ` — ${item.detail}` : ""}
                  </Typography>
                </Box>
              ))}
            </Stack>
          )}
        </SectionCard>
      ) : null}

      <ClientFormDialog
        open={editOpen}
        title="Edit client"
        submitLabel="Save"
        initialEmail={client.email}
        initialDisplayName={client.display_name ?? ""}
        onClose={() => setEditOpen(false)}
        onSubmit={async (values) => {
          await updateClient(clientId, {
            email: values.email,
            displayName: values.displayName || null,
          });
          setNotice("Client updated. Permanent UUID unchanged.");
          await load();
        }}
      />

      <ConfirmDialog
        open={archiveOpen}
        title="Archive client"
        description="Archive this client? Related records remain attached to the same UUID."
        confirmLabel="Archive"
        onClose={() => setArchiveOpen(false)}
        onConfirm={() => {
          void archiveClient(clientId)
            .then(async () => {
              setArchiveOpen(false);
              setNotice("Client archived.");
              await load();
            })
            .catch((err: unknown) => {
              setError(err instanceof Error ? err.message : "Archive failed");
              setArchiveOpen(false);
            });
        }}
      />
    </>
  );
}
