"use client";

import { useEffect, useState } from "react";
import { IeumInstallPrompt } from "@/components/pwa/IeumInstallPrompt";
import {
  isInstallDismissed,
  isStandaloneDisplay,
  type BeforeInstallPromptEventLike,
} from "@/lib/pwa/install";

/**
 * Phase 10 — register network-only SW + mount install guidance.
 * Hidden when already standalone / dismissed.
 */
export function IeumPwaRoot() {
  const [ready, setReady] = useState(false);
  const [standalone, setStandalone] = useState(true);
  const [dismissed, setDismissed] = useState(true);
  const [deferred, setDeferred] = useState<BeforeInstallPromptEventLike | null>(
    null,
  );

  useEffect(() => {
    setStandalone(isStandaloneDisplay());
    setDismissed(isInstallDismissed());
    setReady(true);

    function onChange() {
      setStandalone(isStandaloneDisplay());
    }
    const mq = window.matchMedia?.("(display-mode: standalone)");
    mq?.addEventListener?.("change", onChange);

    function onBip(e: Event) {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEventLike);
    }
    window.addEventListener("beforeinstallprompt", onBip);

    function onInstalled() {
      setStandalone(true);
      setDeferred(null);
    }
    window.addEventListener("appinstalled", onInstalled);

    // Network-only SW: updateViaCache none so Preview deploys pick up sw.js.
    if ("serviceWorker" in navigator) {
      void navigator.serviceWorker
        .register("/sw.js", { scope: "/", updateViaCache: "none" })
        .then((reg) => {
          void reg.update();
        })
        .catch(() => {
          /* Preview/file:// may reject — install UI still works via manifest */
        });
    }

    return () => {
      mq?.removeEventListener?.("change", onChange);
      window.removeEventListener("beforeinstallprompt", onBip);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (!ready || standalone || dismissed) return null;

  return (
    <IeumInstallPrompt
      deferredPrompt={deferred}
      onDismissed={() => setDismissed(true)}
      onInstalled={() => setStandalone(true)}
    />
  );
}
