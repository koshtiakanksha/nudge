"use client";

import { useMemo, useState } from "react";
import { cn } from "@/lib/format";
import { addDays } from "@/lib/runway";
import { dismissMonthly, saveCategory } from "@/lib/nudge/actions";
import { bigDay, cards, compare, heat, isYear, outlook, slices, topPlaces, totalsOf, yearInvesting, type CardText, type Comparison, type Slice } from "@/lib/nudge/dashboard";
import { shortDay } from "@/lib/nudge/dates";
import type { Forecast } from "@/lib/nudge/forecast";
import { addMonths, firstMonth, monthName, monthOf, monthSpending } from "@/lib/nudge/history";
import { exactMoney, money } from "@/lib/nudge/money";
import { notes, shortMonth, yearBars, yearNotes } from "@/lib/nudge/month-view";
import { chart, dayText } from "@/lib/nudge/plan-view";
import { MonthArrows, type ScreenProps } from "./month-screen";
import { Button, Card, Heading, Meter, Segments, TextButton } from "./ui";

export type View = "month" | "year";
const VIEWS: { id: View; name: string }[] = [
  { id: "month", name: "Month" },
  { id: "year", name: "Year" },
];

/** `period` is the month or year being shown. */
type PartProps = Omit<ScreenProps, "month" | "setMonth"> & { period: string };

export function InsightsScreen({ month, setMonth, onEntries, startIn = "month", ...rest }: ScreenProps & { onEntries: () => void; startIn?: View }) {
  const { state, today } = rest;
  const [view, setView] = useState<View>(startIn);
  const year = month.slice(0, 4);
  const period = view === "year" ? year : month;
  const now = monthOf(today);
  const first = firstMonth(state, today);
  const parts = { ...rest, period };
  const comparison = useMemo(() => compare(state, period, today), [state, period, today]);
  const empty = useMemo(() => totalsOf(state, period).months === 0, [state, period]);
  const move = (by: 1 | -1) => {
    const next = addMonths(month, view === "year" ? by * 12 : by);
    setMonth(next < first ? first : next > now ? now : next);
  };
  return (
    <>
      <div className="mt-4">
        <Segments label="Show a month or a year" options={VIEWS} value={view} onChange={setView} />
      </div>
      <MonthArrows label={view === "year" ? year : monthName(month)} back={view === "year" ? year > first.slice(0, 4) : month > first} next={view === "year" ? year < now.slice(0, 4) : month < now} move={move} />
      <Cards {...parts} comparison={comparison} />
      {empty ? (
        <p className="mt-10 text-slate">Nothing added for {view === "year" ? year : shortMonth(month)} yet.</p>
      ) : (
        <>
          {view === "year" && (
            <YearChart
              {...parts}
              onPick={(picked) => {
                setMonth(picked);
                setView("month");
                window.scrollTo({ top: 0 });
              }}
            />
          )}
          <Heading>Where it went</Heading>
          <WhereItWent key={period} {...parts} comparison={comparison} />
          {view === "month" && <TextButton onClick={onEntries}>See {shortMonth(month)}&apos;s entries</TextButton>}
          <Heading>Top places</Heading>
          <TopPlaces {...parts} />
          <Heading>When you spend</Heading>
          <WhenYouSpend key={`days ${period}`} {...parts} />
        </>
      )}
      <Heading>Investing</Heading>
      <Investing {...parts} />
      <Outlook {...parts} />
      <Heading>Worth knowing</Heading>
      <Notes {...parts} />
    </>
  );
}

// --- Cards --------------------------------------------------------------------------

const TONE = { good: "text-moss", bad: "text-amber" };

function Cards({ state, today, period, comparison }: PartProps & { comparison: Comparison | null }) {
  const found = useMemo(() => cards(state, period, today, comparison), [state, period, today, comparison]);
  const list: [string, CardText][] = [["Kept", found.kept], ["Savings rate", found.rate], ["Spent", found.spent], ["Invested", found.invested]];
  return (
    <dl className="-mt-2 grid grid-cols-2 gap-3">
      {list.map(([name, { value, note, tone }]) => (
        <Card key={name} className="!p-4">
          <dt className="text-sm text-slate">{name}</dt>
          <dd className="mt-1 font-display text-2xl">{value ?? "–"}</dd>
          <dd className={cn("mt-1 text-sm leading-snug", tone ? TONE[tone] : "text-slate")}>{note}</dd>
        </Card>
      ))}
    </dl>
  );
}

// --- Year in bars ----------------------------------------------------------------------

/** Two bars for each month that has something: what came in and what was spent. Tapping one opens that month. */
function YearChart({ state, today, period, onPick }: PartProps & { onPick: (month: string) => void }) {
  const { months, ticks } = useMemo(() => yearBars(state, period, today), [state, period, today]);
  const filled = months.filter((m) => !m.empty);
  const top = ticks[ticks.length - 1];
  const height = (amount: number) => ({ height: `${(Math.max(0, amount) / top) * 100}%`, minHeight: amount > 0 ? 2 : 0 });
  return (
    <figure className="mt-10">
      <div className="flex">
        <div aria-hidden className="relative h-44 w-11 shrink-0 text-xs text-slate">
          {ticks.map((tick) => (
            <span key={tick} className="absolute right-2 translate-y-1/2 tabular-nums" style={{ bottom: `${(tick / top) * 100}%` }}>
              {money(tick)}
            </span>
          ))}
        </div>
        <div className="relative min-w-0 flex-1">
          <div aria-hidden className="absolute inset-x-0 top-0 h-44">
            {ticks.map((tick) => (
              <div key={tick} className="absolute inset-x-0 border-t border-line" style={{ bottom: `${(tick / top) * 100}%` }} />
            ))}
          </div>
          <ul className="relative flex">
            {filled.map((m, i) => {
              const words = `${m.earned === null ? "" : `${exactMoney(m.earned)} in, `}${exactMoney(m.spent)} spent`;
              return (
                <li key={m.month} className="min-w-0 max-w-20 flex-1">
                  <button type="button" aria-label={`${monthName(m.month)}, ${words}`} title={`${shortMonth(m.month)}: ${words}`} onClick={() => onPick(m.month)} className="group block w-full">
                    <span className="flex h-44 items-end justify-center gap-0.5 rounded-t-md group-hover:bg-moss/5">
                      <span className="grow-up w-1/3 max-w-4 rounded-t-sm bg-[rgb(var(--in))]" style={{ ...height(m.earned ?? 0), animationDelay: `${i * 30}ms` }} />
                      <span className="grow-up w-1/3 max-w-4 rounded-t-sm bg-moss" style={{ ...height(m.spent), animationDelay: `${i * 30 + 60}ms` }} />
                    </span>
                    <span className="block pb-2 pt-1.5 text-center text-xs text-slate">{filled.length > 8 ? shortMonth(m.month).charAt(0) : shortMonth(m.month).slice(0, 3)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
      <figcaption className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-slate">
        <span className="flex items-center gap-2">
          <span aria-hidden className="h-2.5 w-2.5 rounded-sm bg-[rgb(var(--in))]" />
          In
        </span>
        <span className="flex items-center gap-2">
          <span aria-hidden className="h-2.5 w-2.5 rounded-sm bg-moss" />
          Spent
        </span>
        <span>Tap a month to open it.</span>
      </figcaption>
    </figure>
  );
}

// --- Where it went ------------------------------------------------------------------------

const shade = (i: number) => `rgb(var(--part-${i + 1}))`;
const GAP = 0.6; // of 100 around the ring

function Change({ change }: { change: Slice["change"] }) {
  if (change === null) return null;
  if (change === "new") return <>new</>;
  if (change === 0) return <>same</>;
  return (
    <span className={change < 0 ? TONE.good : TONE.bad}>
      {change > 0 ? "+" : "-"}
      {Math.abs(change).toLocaleString("en-US")}%
    </span>
  );
}

/** The list is in the same order as the ring, so it reads without the shades. Tapping a row shows it in the middle. */
function WhereItWent({ state, period, comparison }: PartProps & { comparison: Comparison | null }) {
  const [picked, setPicked] = useState<string | null>(null);
  const parts = useMemo(() => slices(state, period, comparison), [state, period, comparison]);
  const spent = useMemo(() => totalsOf(state, period).spent, [state, period]);
  if (parts.length === 0) return <p className="text-slate">Nothing spent.</p>;
  const total = parts.reduce((sum, part) => sum + part.amount, 0);
  const shown = parts.find((part) => part.id === picked);
  let at = 0;
  return (
    <>
      <div className="relative mx-auto my-6 h-52 w-52">
        <svg viewBox="0 0 100 100" aria-hidden className="settle h-full w-full -rotate-90">
          {parts.map((part, i) => {
            const size = (part.amount / total) * 100;
            const from = at;
            at += size;
            return (
              <circle
                key={part.id}
                cx="50"
                cy="50"
                r="42"
                fill="none"
                pathLength={100}
                strokeWidth="13"
                strokeDasharray={parts.length === 1 ? undefined : `${Math.max(0.4, size - GAP)} 100`}
                strokeDashoffset={-from}
                style={{ stroke: shade(i), opacity: shown && shown !== part ? 0.3 : 1 }}
                className="cursor-pointer transition-opacity"
                onClick={() => setPicked(picked === part.id ? null : part.id)}
              >
                <title>{`${part.name}: ${exactMoney(part.amount)}`}</title>
              </circle>
            );
          })}
        </svg>
        <div aria-live="polite" className="pointer-events-none absolute inset-9 flex flex-col items-center justify-center text-center">
          <span className="font-display text-2xl">{money(shown ? shown.amount : spent)}</span>
          <span className="line-clamp-2 max-w-full break-words text-sm leading-tight text-slate">{shown ? `${shown.name}, ${shown.share < 1 ? "under 1" : shown.share}%` : "spent"}</span>
        </div>
      </div>
      <ul className="divide-y divide-line border-y border-line">
        {parts.map((part, i) => (
          <li key={part.id}>
            <button type="button" aria-pressed={shown === part} onClick={() => setPicked(picked === part.id ? null : part.id)} className="flex min-h-11 w-full items-center gap-3 py-2 text-left">
              <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ backgroundColor: shade(i) }} />
              <span className="min-w-0 flex-1 break-words">{part.name}</span>
              <span className="shrink-0 tabular-nums">{exactMoney(part.amount)}</span>
              {comparison && (
                <span className="w-14 shrink-0 text-right text-sm tabular-nums text-slate">
                  <Change change={part.change} />
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>
      {comparison && <p className="mt-2 text-sm text-slate">Changes are against what you&apos;d spent {comparison.when}.</p>}
    </>
  );
}

// --- Places and days ------------------------------------------------------------------------

const NO_ENTRIES = "This needs single entries. Month totals don't say where or when.";

function TopPlaces({ state, period }: PartProps) {
  const places = useMemo(() => topPlaces(state, period), [state, period]);
  if (places.length === 0) return <p className="text-slate">{NO_ENTRIES}</p>;
  return (
    <ol className="divide-y divide-line border-y border-line">
      {places.map(({ name, amount, visits }) => (
        <li key={name} className="flex items-baseline gap-4 py-3">
          <span className="min-w-0 flex-1 break-words">{name}</span>
          <span className="shrink-0 text-sm text-slate">
            {visits} {visits === 1 ? "visit" : "visits"}
          </span>
          <span className="min-w-16 shrink-0 text-right tabular-nums">{exactMoney(amount)}</span>
        </li>
      ))}
    </ol>
  );
}

// Text on the darkest one switches to the page color, so it can be read.
const HEAT = ["bg-line/40 text-slate", "bg-moss/[.14] text-ink", "bg-moss/30 text-ink", "bg-moss/[.52] text-ink", "bg-moss text-paper"];
const WEEKDAYS = ["M", "T", "W", "T", "F", "S", "S"];

function WhenYouSpend({ state, today, period }: PartProps) {
  const rows = useMemo(() => heat(state, period, today), [state, period, today]);
  const line = useMemo(() => bigDay(state, period, today), [state, period, today]);
  const [picked, setPicked] = useState<string | null>(null);
  if (rows.length === 0) return <p className="text-slate">{NO_ENTRIES}</p>;
  const shown = rows.flatMap((row) => row.cells).find((cell) => cell?.id === picked);
  const named = rows.some((row) => row.name);
  const grid = cn("grid gap-1", named ? "grid-cols-[2rem_repeat(7,minmax(0,1fr))]" : "grid-cols-7");
  return (
    <>
      <div className="mx-auto max-w-sm">
        <div aria-hidden className={cn(grid, "mb-1 text-center text-xs text-slate")}>
          {named && <span />}
          {WEEKDAYS.map((day, i) => (
            <span key={i}>{day}</span>
          ))}
        </div>
        <div className="space-y-1">
          {rows.map((row, i) => (
            <div key={row.name ?? i} className={grid}>
              {named && <span className="self-center text-xs text-slate">{row.name}</span>}
              {row.cells.map((cell, j) =>
                !cell ? (
                  <span key={j} />
                ) : cell.level === null ? (
                  <span key={cell.id} className="flex h-9 items-center justify-center text-xs text-slate/60">
                    {cell.text}
                  </span>
                ) : (
                  <button key={cell.id} type="button" aria-label={cell.label} aria-pressed={cell.id === picked} title={cell.label} onClick={() => setPicked(cell.id === picked ? null : cell.id)} className={cn("flex h-9 items-center justify-center rounded-md text-xs tabular-nums", HEAT[cell.level], cell.id === picked && "ring-2 ring-ink ring-offset-1 ring-offset-paper")}>
                    {cell.text}
                  </button>
                )
              )}
            </div>
          ))}
        </div>
        <div className="mt-3 flex min-h-5 items-center justify-between gap-3 text-xs text-slate">
          <span aria-live="polite">{shown ? shown.label : "Rent and other repeats aren't counted."}</span>
          <span aria-hidden className="flex shrink-0 items-center gap-1">
            Less
            {HEAT.map((color) => (
              <span key={color} className={cn("h-2.5 w-2.5 rounded-sm", color)} />
            ))}
            More
          </span>
        </div>
      </div>
      <p className="mt-4">{line}</p>
    </>
  );
}

// --- Investing and forecast --------------------------------------------------------------------

function Investing({ state, today, period }: PartProps) {
  const year = period.slice(0, 4);
  const { invested, goal, waiting, since } = useMemo(() => yearInvesting(state, year, today), [state, year, today]);
  return (
    <>
      <p className="flex items-baseline justify-between gap-4">
        <span>In {year}</span>
        <span>
          <span className="font-display text-xl">{exactMoney(invested)}</span>
          {goal > 0 && <span className="text-sm text-slate"> of {exactMoney(goal)}</span>}
        </span>
      </p>
      {goal > 0 && <Meter used={invested} of={goal} />}
      <p className="mt-2 text-sm text-slate">
        {goal > 0 ? (since ? `Your goal started in ${since}. ` : "") : `No goal for ${year}. You can set a monthly one in Settings. `}
        {waiting !== null && waiting > 0 && `${exactMoney(waiting)} is waiting to invest.`}
      </p>
    </>
  );
}

function Outlook({ state, today }: PartProps) {
  const found = useMemo(() => outlook(state, today), [state, today]);
  return (
    <Card className="mt-10">
      <h2 className="text-sm font-medium text-slate">Forecast</h2>
      {found.forecast === null ? (
        <p className="mt-2">{found.text}</p>
      ) : (
        <>
          <p className="mt-2">
            {found.label} <span className="block font-display text-3xl">{found.value}</span>
          </p>
          <ForecastLine found={found.forecast} today={today} />
          {found.tip && <p className="mt-4 border-t border-line pt-4">{found.tip}</p>}
        </>
      )}
    </Card>
  );
}

/** The expected balance, with the likely range behind it. The slider over it reads out any day. */
function ForecastLine({ found, today }: { found: Forecast; today: string }) {
  const [day, setDay] = useState<number | null>(null);
  const { line, band, x, y, ticks } = useMemo(() => chart(found, today), [found, today]);
  const last = found.line.length - 1;
  const at = day ?? last;
  const labels = [ticks[0], 0, ticks[ticks.length - 1]].filter((tick, i, all) => all.indexOf(tick) === i);
  return (
    <figure className="mt-4">
      <div className="flex">
        <div aria-hidden className="relative h-24 w-14 shrink-0 text-xs text-slate">
          {labels.map((tick) => (
            <span key={tick} className="absolute left-0 -translate-y-1/2 tabular-nums" style={{ top: `${y(tick)}%` }}>
              {money(tick)}
            </span>
          ))}
        </div>
        <div className="relative h-24 min-w-0 flex-1 rounded-sm focus-within:outline focus-within:outline-2 focus-within:outline-offset-4 focus-within:outline-moss">
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden className="absolute inset-0 h-full w-full overflow-visible">
            {labels.map((tick) => (
              <line key={tick} x1="0" x2="100" y1={y(tick)} y2={y(tick)} vectorEffect="non-scaling-stroke" style={{ stroke: "rgb(var(--line))" }} />
            ))}
            <polygon points={band} style={{ fill: "rgb(var(--moss) / .12)" }} />
            <polyline points={line} fill="none" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" style={{ stroke: "rgb(var(--moss))" }} />
          </svg>
          {day !== null && <span aria-hidden className="absolute inset-y-0 w-px bg-slate/50" style={{ left: `${x(at)}%` }} />}
          <span aria-hidden className="absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-moss ring-2 ring-card" style={{ left: `${x(at)}%`, top: `${y(found.line[at])}%` }} />
          <input type="range" aria-label="Pick a day" min={0} max={last} value={at} aria-valuetext={dayText(found, today, at)} onChange={(e) => setDay(Number(e.target.value))} className="absolute inset-0 h-full w-full cursor-pointer touch-pan-y opacity-0" />
        </div>
      </div>
      <div aria-hidden className="ml-14 mt-1.5 flex justify-between text-xs text-slate">
        <span>Today</span>
        <span>{shortDay(addDays(today, last))}</span>
      </div>
      <figcaption className="mt-2 text-sm text-slate">{day === null ? "The light area is the likely range. Slide along the line to see a day." : dayText(found, today, day)}</figcaption>
    </figure>
  );
}

function Notes({ state, today, period, update, say }: PartProps) {
  const found = useMemo(() => (isYear(period) ? yearNotes(state, period, today) : notes(state, period, today)), [state, period, today]);
  if (found.length === 0) return <p className="text-slate">Notes show up here once there are a few entries.</p>;
  return (
    <ul className="space-y-4">
      {found.map(({ text, offer }) => (
        <li key={text} className="break-words leading-relaxed">
          {text}
          {offer && (
            <div className="mt-3 flex gap-3">
              <Button
                primary
                onClick={() => {
                  update((s, day) => saveCategory(s, offer.category, day));
                  say(`${offer.category.name} repeats by itself from now on.`, true);
                }}
              >
                Add it
              </Button>
              <Button onClick={() => update((s) => dismissMonthly(s, offer.key))}>No</Button>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
