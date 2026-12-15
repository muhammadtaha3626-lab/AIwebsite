"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { Button, Grid, Stack } from "@mui/material";
import type { GridColDef } from "@mui/x-data-grid";
import {
  FixtureBanner,
  LoadingSkeleton,
  PageHeader,
  SectionCard,
  StatCard,
  StatusChip,
} from "@/components/ui";
import {
  clientTableFixtures,
  dashboardStatFixtures,
} from "@/features/dashboard/fixtures";

const DataTable = dynamic(
  () => import("@/components/ui").then((mod) => ({ default: mod.DataTable })),
  {
    loading: () => <LoadingSkeleton variant="table" />,
    ssr: false,
  },
);

const columns: GridColDef[] = [
  { field: "displayName", headerName: "Client", flex: 1, minWidth: 180 },
  { field: "email", headerName: "Email (Client ID)", flex: 1, minWidth: 200 },
  { field: "projects", headerName: "Projects", width: 110 },
  {
    field: "status",
    headerName: "Status",
    width: 130,
    renderCell: (params) => <StatusChip status={String(params.value)} />,
  },
];

export default function DashboardPage() {
  const [loadingPreview, setLoadingPreview] = React.useState(false);

  return (
    <>
      <PageHeader
        title="Dashboard"
        description="Agency overview shell. Metrics below are labelled development fixtures only."
        actions={
          <>
            <Button component={Link} href="/meetings?new=1" variant="contained">
              New meeting
            </Button>
            <Button component={Link} href="/meetings" variant="outlined">
              Meetings
            </Button>
            <Button
              variant="outlined"
              onClick={() => {
                setLoadingPreview(true);
                window.setTimeout(() => setLoadingPreview(false), 900);
              }}
            >
              Preview loading
            </Button>
          </>
        }
      />
      <FixtureBanner />

      {loadingPreview ? (
        <LoadingSkeleton variant="cards" />
      ) : (
        <Grid container spacing={2} sx={{ mb: 3 }}>
          {dashboardStatFixtures.map((stat) => (
            <Grid key={stat.id} size={{ xs: 12, sm: 6, md: 4 }}>
              <StatCard
                label={stat.label}
                value={stat.value}
                helper={stat.helper}
                fixture
              />
            </Grid>
          ))}
        </Grid>
      )}

      <SectionCard
        title="Clients (fixture table)"
        subheader="MUI X Data Grid Community · development fixtures"
      >
        <Stack spacing={2}>
          <DataTable rows={clientTableFixtures} columns={columns} />
        </Stack>
      </SectionCard>
    </>
  );
}
