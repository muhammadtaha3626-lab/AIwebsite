"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Button,
  Chip,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import { EmptyState, LoadingSkeleton, PageHeader, SectionCard } from "@/components/ui";

type SignupRequestRow = {
  id: string;
  email: string;
  full_name: string | null;
  status: "pending" | "approved" | "rejected";
  created_at: string;
};

export function SignupRequestsView() {
  const [rows, setRows] = useState<SignupRequestRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/signup-requests?status=pending");
      const body = await res.json();
      if (!res.ok) {
        throw new Error(body?.error?.message ?? "Failed to load signup requests.");
      }
      setRows(body.requests ?? []);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Failed to load.");
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function decide(id: string, action: "approve" | "reject") {
    setBusyId(id);
    setError(null);
    try {
      const res = await fetch(`/api/v1/signup-requests/${id}/${action}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const body = await res.json();
      if (!res.ok) {
        throw new Error(body?.error?.message ?? `Failed to ${action} request.`);
      }
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : `Failed to ${action}.`);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <>
      <PageHeader
        title="Signup requests"
        description="Client self-signups wait here until agency admin or staff verify and activate the account."
        actions={
          <Button variant="outlined" onClick={() => void load()} disabled={loading}>
            Refresh
          </Button>
        }
      />

      {error ? (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      ) : null}

      <SectionCard title="Pending verification">
        {loading ? <LoadingSkeleton variant="table" /> : null}
        {!loading && rows.length === 0 ? (
          <EmptyState
            title="No pending signups"
            description="When a client requests access, it appears here for approval."
          />
        ) : null}
        {!loading && rows.length > 0 ? (
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Name</TableCell>
                <TableCell>Email</TableCell>
                <TableCell>Requested</TableCell>
                <TableCell>Status</TableCell>
                <TableCell align="right">Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.id}>
                  <TableCell>{row.full_name || "—"}</TableCell>
                  <TableCell>{row.email}</TableCell>
                  <TableCell>
                    <Typography variant="body2" color="text.secondary">
                      {new Date(row.created_at).toLocaleString()}
                    </Typography>
                  </TableCell>
                  <TableCell>
                    <Chip size="small" label={row.status} color="warning" />
                  </TableCell>
                  <TableCell align="right">
                    <Stack direction="row" spacing={1} justifyContent="flex-end">
                      <Button
                        size="small"
                        variant="contained"
                        disabled={busyId === row.id}
                        onClick={() => void decide(row.id, "approve")}
                      >
                        Approve
                      </Button>
                      <Button
                        size="small"
                        variant="outlined"
                        color="error"
                        disabled={busyId === row.id}
                        onClick={() => void decide(row.id, "reject")}
                      >
                        Reject
                      </Button>
                    </Stack>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : null}
      </SectionCard>
    </>
  );
}
