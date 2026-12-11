"use client";

/**
 * Re-export AuthProvider's useAuth — single session source of truth.
 * Guest JoinGate / hostToken remain independent.
 */
export { useAuth, type AuthState } from "@/components/auth/AuthProvider";
