"use client";

import { useState } from "react";
import { isInstalled } from "@/lib/nudge/device";

/** How to add Nudge to an iPhone. Hidden once it's open from the Home Screen. */
export function HomeScreenGuide({ hasNumbers }: { hasNumbers: boolean }) {
  const [installed] = useState(isInstalled);
  if (installed) return null;
  return (
    <details className="mt-4 rounded-lg border border-line bg-white/60 px-4">
      <summary className="cursor-pointer py-3 font-medium">Add Nudge to your iPhone Home Screen</summary>
      <div className="pb-4 text-sm">
        <p className="text-slate">It opens full screen like an app, even with no signal.</p>
        <ol className="mt-2 list-decimal space-y-1.5 pl-5">
          {hasNumbers && <li>Tap Export below. The app keeps its own numbers and starts empty.</li>}
          <li>In Safari, tap Share (the square with an arrow). On newer iPhones it&apos;s under •••.</li>
          <li>Scroll down and tap Add to Home Screen. If you see Open as Web App, keep it on. Tap Add.</li>
          <li>Open Nudge from its icon once while you&apos;re online.</li>
          {hasNumbers && <li>In the app&apos;s Setup, tap Import and pick the file you exported.</li>}
        </ol>
        {!hasNumbers && <p className="mt-2 text-slate">Do this before you set up. The app keeps its own numbers, separate from Safari.</p>}
      </div>
    </details>
  );
}
