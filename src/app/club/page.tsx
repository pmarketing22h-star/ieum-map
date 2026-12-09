import { redirect } from "next/navigation";
import { APP_PATHS } from "@/lib/auth/app-paths";

/**
 * Legacy `/club` (Phase 7.7 stub) → live hub at `/clubs`.
 */
export default function ClubLegacyRedirectPage() {
  redirect(APP_PATHS.club);
}
