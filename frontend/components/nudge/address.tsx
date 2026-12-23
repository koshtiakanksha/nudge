"use client";

import { useEffect, useState } from "react";
import { exactMoney } from "@/lib/nudge/money";
import { HOME, isTestCopy, receive, sendHome } from "@/lib/nudge/move";
import type { NudgeState } from "@/lib/nudge/state";
import { Button } from "./ui";
import type { Say } from "./use-nudge";

const BOX = "mb-4 rounded-lg border border-line bg-card p-5";

/** Test copies look the same but start empty, which looks like lost data. */
export function TestCopyNotice({ state, say }: { state: NudgeState; say: Say }) {
  if (!isTestCopy(window.location.origin)) return null;
  return (
    <aside aria-label="Test copy" className="border-b border-line text-sm">
      <details>
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between text-slate [&::-webkit-details-marker]:hidden">
          This is a test copy <span className="underline underline-offset-4">More</span>
        </summary>
        <p>Each web address keeps its own numbers, so what you enter here doesn&apos;t show up in your real Nudge.</p>
        <div className="flex flex-wrap items-center gap-x-5">
          <a href={HOME} className="inline-flex h-11 items-center text-sm font-medium text-moss underline underline-offset-2">
            Open my real Nudge
          </a>
          {state.setupDone && (
            <button
              type="button"
              className="h-11 text-sm font-medium text-moss underline underline-offset-2"
              onClick={() => !sendHome(state) && say("Your browser blocked the new tab. Use Export in Settings instead.")}
            >
              Move these numbers there
            </button>
          )}
        </div>
      </details>
    </aside>
  );
}

const summary = (state: NudgeState) => `${exactMoney(state.balance)} balance, ${state.log.length} ${state.log.length === 1 ? "item" : "items"} logged`;

/** Asks before using numbers sent from a test copy. */
export function ArrivingNumbers({ state, onUse }: { state: NudgeState | null; onUse: (state: NudgeState) => void }) {
  const [arrived, setArrived] = useState<NudgeState | null>(null);
  useEffect(() => receive(setArrived), []);
  return arrived && <Arrived arrived={arrived} here={state} onUse={() => (setArrived(null), onUse(arrived))} onKeep={() => setArrived(null)} />;
}

export function Arrived({ arrived, here, onUse, onKeep }: { arrived: NudgeState; here: NudgeState | null; onUse: () => void; onKeep: () => void }) {
  return (
    <aside aria-label="Numbers from the test copy" className={BOX}>
      <p className="font-medium">Use the numbers from the test copy?</p>
      <p className="mt-1 text-sm">Coming in: {summary(arrived)}.</p>
      {here?.setupDone && <p className="text-sm">This replaces what&apos;s here: {summary(here)}.</p>}
      <div className="mt-3 grid grid-cols-2 gap-3">
        <Button primary onClick={onUse}>
          Use them
        </Button>
        <Button onClick={onKeep}>{here?.setupDone ? "Keep mine" : "No"}</Button>
      </div>
    </aside>
  );
}
