"use client";

import type { ReactNode } from "react";
import { AuthProvider } from "./AuthProvider";

/** Client boundary so root layout can wrap children with AuthProvider. */
export function AuthProviderGate({ children }: { children: ReactNode }) {
  return <AuthProvider>{children}</AuthProvider>;
}
