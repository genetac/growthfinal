"use client";

import { useEffect, useState } from "react";

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

export function MobilePwaRegister() {
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  const [standalone, setStandalone] = useState(false);

  useEffect(() => {
    queueMicrotask(() => setStandalone(window.matchMedia?.("(display-mode: standalone)")?.matches || Boolean((navigator as Navigator & { standalone?: boolean }).standalone)));
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/mobile-sw.js", { scope: "/mobile" }).catch(() => {});
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPromptEvent);
    };
    const onInstalled = () => { setInstallPrompt(null); setStandalone(true); };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (standalone || !installPrompt) return null;
  return <button className="mobile-pwa-install" type="button" onClick={async () => {
    const current = installPrompt;
    setInstallPrompt(null);
    await current.prompt();
    await current.userChoice.catch(() => ({ outcome: "dismissed" as const, platform: "" }));
  }}>Install Growth OS</button>;
}
