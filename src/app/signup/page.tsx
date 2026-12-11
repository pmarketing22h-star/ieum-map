import { redirect } from "next/navigation";

/** Phase 5.1.1 — email signup removed; Google OAuth only via /login. */
export default function SignupRedirectPage() {
  redirect("/login");
}
