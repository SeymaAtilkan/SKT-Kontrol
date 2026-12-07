"use client";

import { useEffect } from "react";

/** Üretim ortamında service worker'ı kaydeder (PWA çevrimdışı kabuk). */
export function ServiceWorkerRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch((err) => {
      console.warn("Service worker kaydedilemedi", err);
    });
  }, []);
  return null;
}
