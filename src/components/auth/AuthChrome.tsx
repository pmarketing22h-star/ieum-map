"use client";

import { ProfileMemberMenu } from "@/components/profile/ProfileMemberMenu";

/**
 * Compact auth status for map chrome.
 * Guest CTA or member profile menu (Phase 5.4). Never shows Google email.
 */
export function AuthChrome() {
  return <ProfileMemberMenu />;
}
