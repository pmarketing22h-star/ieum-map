import { NextResponse } from "next/server";
import { isAuthDebugServerEnabled } from "@/lib/auth/auth-debug";

/**
 * Preview-gated build identity for Auth diagnosis.
 * No secrets — commit SHA / Vercel env only.
 */
export async function GET() {
  if (!isAuthDebugServerEnabled()) {
    return NextResponse.json({ error: "not_available" }, { status: 404 });
  }
  return NextResponse.json({
    ok: true,
    vercelEnv: process.env.VERCEL_ENV ?? null,
    gitCommitSha: process.env.VERCEL_GIT_COMMIT_SHA ?? null,
    gitCommitRef: process.env.VERCEL_GIT_COMMIT_REF ?? null,
    expectedTipPrefix: "8abd45b",
    matchesExpectedTip: Boolean(
      process.env.VERCEL_GIT_COMMIT_SHA?.startsWith("8abd45b"),
    ),
  });
}
