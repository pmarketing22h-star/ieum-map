import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const EXPECTED_REF = "ifdrqrznkrlgkguobjjj";

/**
 * Preview diagnosis — no secrets/tokens/email.
 * Exposes deploy SHA + Supabase project ref from public URL env only.
 */
export async function GET() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || "";
  let supabaseHost = "";
  let supabaseRef = "";
  try {
    const u = new URL(url);
    supabaseHost = u.host;
    supabaseRef = u.hostname.split(".")[0] || "";
  } catch {
    supabaseHost = "";
    supabaseRef = "";
  }

  const sha =
    process.env.VERCEL_GIT_COMMIT_SHA ||
    process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA ||
    process.env.NEXT_PUBLIC_BUILD_SHA ||
    "local";

  return NextResponse.json({
    sha,
    shaShort: sha.slice(0, 7),
    supabaseHost,
    supabaseRef,
    expectedRef: EXPECTED_REF,
    refMatch: supabaseRef === EXPECTED_REF,
    hasSupabaseUrl: Boolean(url),
    vercelEnv: process.env.VERCEL_ENV || null,
  });
}
