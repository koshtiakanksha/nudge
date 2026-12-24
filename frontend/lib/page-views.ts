import type { BeforeSendEvent } from "@vercel/analytics/next";

/**
 * What Vercel gets about a visit: that a page was opened, and which one.
 * Anything after the path is cut off, since sign-in links carry codes there.
 */
export function onlyPageViews(event: BeforeSendEvent): BeforeSendEvent | null {
  if (event.type !== "pageview") return null;
  try {
    const { origin, pathname } = new URL(event.url);
    return { type: "pageview", url: origin + pathname };
  } catch {
    return null;
  }
}
