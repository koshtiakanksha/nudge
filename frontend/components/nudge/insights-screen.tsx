"use client";

import { useMemo } from "react";
import { cn } from "@/lib/format";
import { dismissMonthly, saveCategory } from "@/lib/nudge/actions";
import { addMonths, firstMonth, monthName, monthOf, monthSpending } from "@/lib/nudge/history";
import { exactMoney, money } from "@/lib/nudge/money";
import { forecastLine, notes, shortMonth, whereItWent, yearBars } from "@/lib/nudge/month-view";
import { MonthArrows, type ScreenProps } from "./month-screen";
import { Button, Heading, TextButton } from "./ui";

export function InsightsScreen(props: ScreenProps & { onEntries: () => void }) {
  const { state, today, month, setMonth } = props;
  const year = month.slice(0, 4);
  const now = monthOf(today);
  const first = firstMonth(state, today);
  const line = useMemo(() => forecastLine(state, today), [state, today]);
  const move = (by: 1 | -1) => {
    const next = addMonths(month, by * 12);
    setMonth(next < first ? first : next > now ? now : next);
  };
  return (
    <>
      <MonthArrows label={year} back={year > first.slice(0, 4)} next={year < now.slice(0, 4)} move={move} />
      <YearChart {...props} year={year} />
      <Heading>Where it went in {shortMonth(month)}</Heading>
      <WhereItWent {...props} />
      <TextButton onClick={props.onEntries}>See {shortMonth(month)}&apos;s entries</TextButton>
      <Heading>Worth knowing</Heading>
      <Notes {...props} />
      <p className="mt-10 border-t border-line pt-6 font-display text-xl leading-snug">{line}</p>
    </>
  );
}

/** Two bars a month: what came in and what was spent. Tapping one picks the month for everything below. */
function YearChart({ state, today, month, setMonth, year }: ScreenProps & { year: string }) {
  const { months, ticks } = useMemo(() => yearBars(state, year, today), [state, year, today]);
  const top = ticks[ticks.length - 1];
  const picked = monthSpending(state, month);
  const height = (amount: number) => ({ height: `${(Math.max(0, amount) / top) * 100}%`, minHeight: amount > 0 ? 2 : 0 });
  return (
    <figure>
      <p aria-live="polite" className="mb-5 min-h-6">
        <span className="font-medium">{shortMonth(month)}</span>{" "}
        <span className="text-slate">{picked.source ? `${picked.earned === null ? "" : `${exactMoney(picked.earned)} in, `}${exactMoney(picked.spent)} spent` : "nothing added"}</span>
      </p>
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
          <ul key={year} className="relative grid grid-cols-12">
            {months.map((m, i) => {
              const words = m.empty ? "nothing added" : `${m.earned === null ? "" : `${exactMoney(m.earned)} in, `}${exactMoney(m.spent)} spent`;
              return (
                <li key={m.month}>
                  <button type="button" disabled={m.future} aria-pressed={m.month === month} aria-label={`${monthName(m.month)}, ${m.future ? "not here yet" : words}`} title={m.future ? undefined : `${shortMonth(m.month)}: ${words}`} onClick={() => setMonth(m.month)} className="group block w-full">
                    <span className={cn("flex h-44 items-end justify-center gap-0.5 rounded-t-md", m.month === month ? "bg-moss/10" : "group-enabled:group-hover:bg-moss/5")}>
                      <span className="grow-up w-1/4 max-w-3 rounded-t-sm bg-[rgb(var(--in))]" style={{ ...height(m.earned ?? 0), animationDelay: `${i * 30}ms` }} />
                      <span className="grow-up w-1/4 max-w-3 rounded-t-sm bg-moss" style={{ ...height(m.spent), animationDelay: `${i * 30 + 60}ms` }} />
                    </span>
                    <span className={cn("block pb-2 pt-1.5 text-center text-xs", m.month === month ? "font-semibold text-ink" : "text-slate")}>{shortMonth(m.month).charAt(0)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
      <figcaption className="mt-2 flex gap-5 text-sm text-slate">
        <span className="flex items-center gap-2">
          <span aria-hidden className="h-2.5 w-2.5 rounded-sm bg-[rgb(var(--in))]" />
          In
        </span>
        <span className="flex items-center gap-2">
          <span aria-hidden className="h-2.5 w-2.5 rounded-sm bg-moss" />
          Spent
        </span>
      </figcaption>
    </figure>
  );
}

/** One bar. The list under it is in the same order, so it reads without the shades. */
function WhereItWent({ state, month }: ScreenProps) {
  const parts = whereItWent(state, month);
  if (parts.length === 0) return <p className="text-slate">Nothing spent in {shortMonth(month)}.</p>;
  const shade = (i: number) => ({ backgroundColor: `rgb(var(--part-${i + 1}))` });
  return (
    <>
      <div key={month} aria-hidden className="grow-across flex h-10 gap-0.5 overflow-hidden rounded-md">
        {parts.map((part, i) => (
          <span key={part.id} title={`${part.name}: ${exactMoney(part.amount)}`} className="min-w-1" style={{ ...shade(i), flex: `${part.amount} 1 0` }} />
        ))}
      </div>
      <ul className="mt-4">
        {parts.map((part, i) => (
          <li key={part.id} className="flex items-baseline gap-3 py-1.5">
            <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-sm" style={shade(i)} />
            <span className="min-w-0 flex-1 break-words">{part.name}</span>
            <span className="shrink-0 text-sm text-slate">{part.share < 1 ? "under 1" : part.share}%</span>
            <span className="w-20 shrink-0 text-right tabular-nums">{exactMoney(part.amount)}</span>
          </li>
        ))}
      </ul>
    </>
  );
}

function Notes({ state, today, month, update, say }: ScreenProps) {
  const found = useMemo(() => notes(state, month, today), [state, month, today]);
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
