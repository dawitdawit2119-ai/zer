"use client";
import { useEffect, useState } from "react";

/** Registers the service worker (production only) and reports online state. */
export function useOfflineReady(): { online: boolean; ready: boolean } {
  const [online, setOnline] = useState(true);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    setOnline(navigator.onLine);
    const on = () => setOnline(true), off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker
        .register("/sw.js", { scope: "/", updateViaCache: "none" })
        .then(() => navigator.serviceWorker.ready)
        .then((reg) => {
          // hand over every script, style and font this first visit already loaded
          const urls = performance.getEntriesByType("resource").map((e) => e.name)
            .filter((u) => u.includes("/_next/static/"));
          reg.active?.postMessage({ type: "cache-urls", urls });
          setReady(true);
        })
        .catch(() => setReady(false));
    }
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, []);
  return { online, ready };
}
