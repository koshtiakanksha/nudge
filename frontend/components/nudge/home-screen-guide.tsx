"use client";

import { useState } from "react";
import { isInstalled } from "@/lib/nudge/device";
import { askToInstall, isAndroid, useInstall } from "@/lib/nudge/install";
import { Button } from "./ui";

/** How to add Nudge to a phone, this phone's steps first. Hidden once it's open from the Home Screen. */
export function HomeScreenGuide({ hasNumbers }: { hasNumbers: boolean }) {
  const [installed] = useState(isInstalled);
  const [android] = useState(isAndroid);
  const install = useInstall();
  if (installed) return null;
  if (install === "done") return <p role="status">Nudge is installed. Open it from its icon.</p>;
  return (
    <div className="flex flex-col gap-3">
      {install === "ready" && <Button onClick={askToInstall}>Install Nudge</Button>}
      {android && <AndroidSteps />}
      <IPhoneSteps hasNumbers={hasNumbers} />
      {!android && <AndroidSteps />}
    </div>
  );
}

function Steps({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <details className="rounded-lg border border-line bg-card px-5">
      <summary className="cursor-pointer list-none py-3 font-medium [&::-webkit-details-marker]:hidden">{title}</summary>
      <div className="pb-4 text-sm">
        <p className="text-slate">It opens full screen like an app, even with no signal.</p>
        {children}
      </div>
    </details>
  );
}

const LIST = "mt-2 list-decimal space-y-1.5 pl-5";

function AndroidSteps() {
  return (
    <Steps title="Add Nudge to your Android phone">
      <ol className={LIST}>
        <li>In Chrome, tap ⋮ at the top right.</li>
        <li>Tap Install app. On some phones it&apos;s called Add to Home screen.</li>
        <li>Tap Install.</li>
      </ol>
      <p className="mt-2 text-slate">The app and Chrome share the same numbers, so there&apos;s nothing to move. Clearing Chrome&apos;s data for Nudge clears both.</p>
    </Steps>
  );
}

function IPhoneSteps({ hasNumbers }: { hasNumbers: boolean }) {
  return (
    <Steps title="Add Nudge to your iPhone Home Screen">
      <ol className={LIST}>
        {hasNumbers && <li>Open Backup above and tap Export. The app keeps its own numbers and starts empty.</li>}
        <li>In Safari, tap Share (the square with an arrow). On newer iPhones it&apos;s under the three dots.</li>
        <li>Scroll down and tap Add to Home Screen. If you see Open as Web App, keep it on. Tap Add.</li>
        <li>Open Nudge from its icon once while you&apos;re online.</li>
        {hasNumbers && <li>In the app, tap Import on the first page and pick the file you exported.</li>}
      </ol>
      {!hasNumbers && <p className="mt-2 text-slate">Do this before you set up. The app keeps its own numbers, separate from Safari.</p>}
    </Steps>
  );
}
