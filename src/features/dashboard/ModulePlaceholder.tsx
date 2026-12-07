"use client";

import * as React from "react";
import { Button, Stack } from "@mui/material";
import {
  EmptyState,
  ErrorState,
  FixtureBanner,
  LoadingSkeleton,
  PageHeader,
  SectionCard,
} from "@/components/ui";

type ModulePlaceholderProps = {
  title: string;
  description: string;
  emptyTitle?: string;
  emptyDescription?: string;
};

export function ModulePlaceholder({
  title,
  description,
  emptyTitle = "No records yet",
  emptyDescription = "Business data will appear here after later phases wire APIs. This view uses UI scaffolding only.",
}: ModulePlaceholderProps) {
  const [view, setView] = React.useState<"empty" | "loading" | "error">("empty");

  return (
    <>
      <PageHeader title={title} description={description} />
      <FixtureBanner />
      <Stack direction="row" spacing={1} sx={{ mb: 2 }} flexWrap="wrap" useFlexGap>
        <Button
          size="small"
          variant={view === "empty" ? "contained" : "outlined"}
          onClick={() => setView("empty")}
        >
          Empty
        </Button>
        <Button
          size="small"
          variant={view === "loading" ? "contained" : "outlined"}
          onClick={() => setView("loading")}
        >
          Loading
        </Button>
        <Button
          size="small"
          variant={view === "error" ? "contained" : "outlined"}
          onClick={() => setView("error")}
        >
          Error
        </Button>
      </Stack>
      <SectionCard title={`${title} workspace`} subheader="UI shell · no backend logic">
        {view === "loading" ? <LoadingSkeleton variant="table" /> : null}
        {view === "error" ? (
          <ErrorState
            description="Simulated error state for UI review. No request was made."
            onRetry={() => setView("empty")}
          />
        ) : null}
        {view === "empty" ? (
          <EmptyState title={emptyTitle} description={emptyDescription} />
        ) : null}
      </SectionCard>
    </>
  );
}
