"use client";

import { Analytics } from "@vercel/analytics/next";
import { onlyPageViews } from "@/lib/page-views";

/** Counts visits with Vercel Web Analytics. Off in development, so trying things out isn't counted. */
export function PageViews() {
  return process.env.NODE_ENV === "production" ? <Analytics beforeSend={onlyPageViews} /> : null;
}
