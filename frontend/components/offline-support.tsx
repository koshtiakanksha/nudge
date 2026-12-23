"use client";

import { useEffect } from "react";

/** Stores the student pages so they open with no signal. Off in development, where it would serve old code. */
export function OfflineSupport() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => {}); // Nudge still works online without it
  }, []);
  return null;
}
