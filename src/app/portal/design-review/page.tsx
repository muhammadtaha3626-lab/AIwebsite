"use client";

import dynamic from "next/dynamic";
import { LoadingSkeleton } from "@/components/ui";

const DesignReviewView = dynamic(
  () =>
    import("@/features/design/DesignReviewView").then((mod) => ({
      default: mod.DesignReviewView,
    })),
  {
    loading: () => <LoadingSkeleton variant="cards" />,
    ssr: false,
  },
);

export default function PortalDesignReviewPage() {
  return <DesignReviewView mode="portal" />;
}
