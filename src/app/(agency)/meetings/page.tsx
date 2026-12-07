"use client";

import { Suspense } from "react";
import { MeetingsManagerView } from "@/features/meetings/MeetingsManagerView";
import { LoadingSkeleton } from "@/components/ui";

export default function MeetingsPage() {
  return (
    <Suspense fallback={<LoadingSkeleton variant="cards" />}>
      <MeetingsManagerView />
    </Suspense>
  );
}
