/**
 * Preview-only persist evidence (no tokens / keys / email).
 * Written to sessionStorage for /auth/debug.
 */

export const PERSIST_EVIDENCE_KEY = "ieum-map-profile-persist-last";

export interface PersistEvidence {
  at: string;
  op: "insert" | "update" | "select" | "probe";
  ok: boolean;
  httpStatus: number | null;
  code: string | null;
  message: string | null;
  details: string | null;
  hint: string | null;
  supabaseRef: string | null;
  userIdPrefix: string | null;
  payloadKeys: string[];
  rowCountAfter: number | null;
  note?: string;
}

function supabaseRefFromEnv(): string | null {
  const raw = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || "";
  try {
    return new URL(raw).hostname.split(".")[0] || null;
  } catch {
    return null;
  }
}

export function recordPersistEvidence(
  partial: Omit<PersistEvidence, "at" | "supabaseRef"> & {
    supabaseRef?: string | null;
  },
): PersistEvidence {
  const evidence: PersistEvidence = {
    at: new Date().toISOString(),
    supabaseRef: partial.supabaseRef ?? supabaseRefFromEnv(),
    op: partial.op,
    ok: partial.ok,
    httpStatus: partial.httpStatus,
    code: partial.code,
    message: partial.message,
    details: partial.details,
    hint: partial.hint,
    userIdPrefix: partial.userIdPrefix,
    payloadKeys: partial.payloadKeys,
    rowCountAfter: partial.rowCountAfter,
    note: partial.note,
  };
  if (typeof window !== "undefined") {
    try {
      window.sessionStorage.setItem(
        PERSIST_EVIDENCE_KEY,
        JSON.stringify(evidence),
      );
    } catch {
      /* ignore */
    }
  }
  return evidence;
}

export function readPersistEvidence(): PersistEvidence | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(PERSIST_EVIDENCE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as PersistEvidence;
  } catch {
    return null;
  }
}
