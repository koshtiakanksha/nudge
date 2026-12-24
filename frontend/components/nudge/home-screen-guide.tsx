"use client";

import { useState } from "react";
import { isInstalled } from "@/lib/nudge/device";

/** How to add Nudge to an iPhone. Hidden once it's open from the Home Screen. */
export function HomeScreenGuide({ hasNumbers }: { hasNumbers: boolean }) {
  const [installed] = useState(isInstalled);
  if (installed) return null;
  return (
    <details className="rounded-lg border border-line bg-card px-5">
      <summary className="cursor-pointer list-none py-3 font-medium [&::-webkit-details-marker]:hidden">Add Nudge to your iPhone Home Screen</summary>
      <div className="pb-4 text-sm">
        <p className="text-slate">It opens full screen like an app, even with no signal.</p>
        <ol className="mt-2 list-decimal space-y-1.5 pl-5">
          {hasNumbers && <li>Open Backup above and tap Export. The app keeps its own numbers and starts empty.</li>}
          <li>In Safari, tap Share (the square with an arrow). On newer iPhones it&apos;s under the three dots.</li>
          <li>Scroll down and tap Add to Home Screen. If you see Open as Web App, keep it on. Tap Add.</li>
          <li>Open Nudge from its icon once while you&apos;re online.</li>
          {hasNumbers && <li>In the app, tap Import on the first page and pick the file you exported.</li>}
        </ol>
        {!hasNumbers && <p className="mt-2 text-slate">Do this before you set up. The app keeps its own numbers, separate from Safari.</p>}
      </div>
    </details>
  );
}
