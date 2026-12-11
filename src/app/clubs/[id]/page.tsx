import { Suspense } from "react";
import { ClubDetailPageClient } from "@/components/clubs/ClubDetailPageClient";

interface ClubDetailPageProps {
  params: Promise<{ id: string }>;
}

/**
 * Phase 8.4 — club detail + member management.
 * Suspense required by Cache Components for runtime params.
 */
export default function ClubDetailPage({ params }: ClubDetailPageProps) {
  return (
    <Suspense fallback={null}>
      <ClubDetailPageClient params={params} />
    </Suspense>
  );
}
