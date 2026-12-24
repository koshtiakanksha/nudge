"use client";

import { useMemo, useState } from "react";
import { addDays } from "@/lib/runway";
import { bankMoney } from "@/lib/nudge/actions";
import { shortDay } from "@/lib/nudge/dates";
import { lasting, lastingChart, type Lasting as Found } from "@/lib/nudge/lasting";
import { exactMoney, money } from "@/lib/nudge/money";
import { balanceText } from "@/lib/nudge/plan-view";
import type { NudgeState } from "@/lib/nudge/state";
import { Card } from "./ui";

/** "Will my money last?", first on Insights. It's always about today, whatever month is open below. */
export function Lasting({ state, today }: { state: NudgeState; today: string }) {
  const found = useMemo(() => lasting(state, today), [state, today]);
  return (
    <Card className="mt-4">
      <h2 className="font-display text-xl">Will my money last?</h2>
      <p className="mt-1">Money left: {exactMoney(bankMoney(state))} in your bank today</p>
      {found === "ended" ? (
        <p className="mt-3 text-slate">Your end date, {shortDay(state.end)}, has passed. Pick a new one in Settings, under Forecast until.</p>
      ) : found === "early" ? (
        <p className="mt-3 text-slate">Once you have two weeks of purchases, or a spending limit, this says whether it lasts until {shortDay(state.end)}.</p>
      ) : (
        <Answer found={found} state={state} today={today} />
      )}
    </Card>
  );
}

function Answer({ found, state, today }: { found: Found; state: NudgeState; today: string }) {
  const { runsOut, pace, now, target, cuts, fixed, shortAnyway, setAside, tip } = found;
  const end = shortDay(found.end);
  const owed = state.cardOwed ?? 0;
  const uses = pace.from === "spent" ? `Uses your average of ${money(now)} a week` : `Uses your limits, ${money(now)} a week, until there are two weeks of purchases`;
  const off = [setAside > 0 && `${money(setAside)} for savings, investing and goals`, owed > 0 && `the ${exactMoney(owed)} you owe on your card`].filter(Boolean).join(", and ");
  return (
    <>
      <p className={runsOut ? "mt-3 text-lg font-medium text-amber" : "mt-3 text-lg font-medium text-moss"}>
        {!runsOut ? `You'll make it to ${end} with ${money(found.left)} left` : `At this pace, you run short ${runsOut === today ? "today" : `on ${shortDay(runsOut)}`}`}
      </p>
      {found.line.length > 1 && <Lines found={found} today={today} />}
      {target !== null && (
        <div className="mt-4 rounded-lg bg-moss/10 p-4">
          <p className="font-medium text-moss">
            To make it to {end}: spend {money(now - target)} less a week
          </p>
          <p className="mt-1">
            {money(now)} a week now → {money(target)} a week
          </p>
          {cuts.length > 0 && (
            <ul aria-label="Where to spend less" className="mt-3 space-y-1.5 border-t border-moss/20 pt-3">
              {cuts.map(({ id, name, less, up }) => (
                <li key={id} className="flex items-baseline justify-between gap-4">
                  <span className="min-w-0 break-words">
                    {name}
                    {up && <span className="block text-sm text-slate">{`${money(up.amount)} more than ${up.when}`}</span>}
                  </span>
                  <span className="shrink-0 tabular-nums">{money(less)} less</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {runsOut && target === null && (
        <p className="mt-4">
          Spending less isn&apos;t enough to make it to {end}. Even with only your fixed costs you&apos;d be {money(shortAnyway)} short, so it takes more income.
        </p>
      )}
      {tip && <p className="mt-4">{tip}</p>}
      <p className="mt-3 text-sm text-slate">
        {uses}, plus your income and repeats.{fixed.length > 0 && ` Fixed costs stay as they are: ${listOf(fixed)}.`}{off && ` Also taken off: ${off}.`}
      </p>
    </>
  );
}

const NAMED = 3;
const listOf = (names: string[]) => (names.length > NAMED ? `${names.slice(0, NAMED).join(", ")} and ${names.length - NAMED} more` : names.join(", "));

/** Your pace, and the one that makes it. The slider over them reads out any day. */
function Lines({ found, today }: { found: Found; today: string }) {
  const [day, setDay] = useState<number | null>(null);
  const { pace, target, x, y, ticks } = useMemo(() => lastingChart(found, today), [found, today]);
  const last = found.line.length - 1;
  const labels = [ticks[0], 0, ticks[ticks.length - 1]].filter((tick, i, all) => all.indexOf(tick) === i);
  const color = found.runsOut ? "rgb(var(--amber))" : "rgb(var(--moss))";
  const read = (at: number) => {
    const [mine, better] = [balanceText(found.line[at]), found.targetLine && balanceText(found.targetLine[at])];
    return `${at === 0 ? "Today" : shortDay(addDays(today, at))}: ${better ? `${mine} at your pace, ${better} at ${money(found.target!)} a week` : mine}`;
  };
  return (
    <figure className="mt-4">
      <div className="flex">
        <div aria-hidden className="relative h-32 w-14 shrink-0 text-xs text-slate">
          {labels.map((tick) => (
            <span key={tick} className="absolute left-0 -translate-y-1/2 tabular-nums" style={{ top: `${y(tick)}%` }}>
              {money(tick)}
            </span>
          ))}
        </div>
        <div className="relative h-32 min-w-0 flex-1 rounded-sm focus-within:outline focus-within:outline-2 focus-within:outline-offset-4 focus-within:outline-moss">
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden className="absolute inset-0 h-full w-full overflow-visible" style={{ clipPath: "inset(-4px -4px 0)" }}>
            {labels.map((tick) => (
              <line key={tick} x1="0" x2="100" y1={y(tick)} y2={y(tick)} vectorEffect="non-scaling-stroke" style={{ stroke: tick === 0 ? "rgb(var(--slate))" : "rgb(var(--line))" }} />
            ))}
            {target && <polyline points={target} fill="none" strokeWidth="2" strokeDasharray="5 4" strokeLinejoin="round" vectorEffect="non-scaling-stroke" style={{ stroke: "rgb(var(--moss))" }} />}
            <polyline points={pace} fill="none" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" style={{ stroke: color }} />
          </svg>
          {day !== null && <span aria-hidden className="absolute inset-y-0 w-px bg-slate/50" style={{ left: `${x(day)}%` }} />}
          {found.crossing !== null && <span aria-hidden className="absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-amber ring-2 ring-card" style={{ left: `${x(found.crossing)}%`, top: `${y(0)}%` }} />}
          <input type="range" aria-label="Pick a day" min={0} max={last} value={day ?? 0} aria-valuetext={read(day ?? 0)} onChange={(e) => setDay(Number(e.target.value))} className="absolute inset-0 h-full w-full cursor-pointer touch-pan-y opacity-0" />
        </div>
      </div>
      <div aria-hidden className="ml-14 mt-1.5 flex justify-between text-xs text-slate">
        <span>Today</span>
        <span>{shortDay(found.end)}</span>
      </div>
      <figcaption className="mt-2 text-sm text-slate">
        <span className="flex flex-wrap gap-x-5 gap-y-1">
          <Key color={color}>Your pace</Key>
          {target && (
            <Key color="rgb(var(--moss))" dashed>
              The pace that makes it
            </Key>
          )}
        </span>
        <span className="mt-1 block">{day === null ? "Slide along the chart to see a day." : read(day)}</span>
      </figcaption>
    </figure>
  );
}

function Key({ color, dashed, children }: { color: string; dashed?: boolean; children: React.ReactNode }) {
  return (
    <span className="flex items-center gap-2">
      <span aria-hidden className="w-5 border-t-2" style={{ borderColor: color, borderStyle: dashed ? "dashed" : "solid" }} />
      {children}
    </span>
  );
}
