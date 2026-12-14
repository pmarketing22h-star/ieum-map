"use client";

import { use } from "react";
import { ClubDetailScreen } from "@/components/clubs/ClubDetailScreen";

interface ClubDetailPageClientProps {
  params: Promise<{ id: string }>;
}

/**
 * Resolve dynamic club id then mount detail screen.
 */
export function ClubDetailPageClient({ params }: ClubDetailPageClientProps) {
  const { id } = use(params);
  return <ClubDetailScreen clubId={id} />;
}
