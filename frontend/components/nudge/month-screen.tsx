"use client";

import { useRef, useState } from "react";
import { cn } from "@/lib/format";
import { answerGoal, deleteMonth } from "@/lib/nudge/actions";
import { hasLimits } from "@/lib/nudge/budgets";
import { monthEnd, shortDay } from "@/lib/nudge/dates";
import { FIRST_DAY } from "@/lib/nudge/entry";
import { addMonths, monthName, monthOf, monthSpending, type MonthSpending } from "@/lib/nudge/history";
import { investing } from "@/lib/nudge/invest";
import { exactMoney } from "@/lib/nudge/money";
import { entriesByDay, entryText, keptShare, recapDue, shortMonth, streak } from "@/lib/nudge/month-view";
import { awaitingAnswer } from "@/lib/nudge/schedule";
import { backupDue, OTHER, type NudgeState } from "@/lib/nudge/state";
import type { Draft } from "./add-screen";
import { BudgetBars } from "./budgets";
import { CountUp } from "./count-up";
import { EditEntry } from "./edit-entry";
import { Recap } from "./recap";
import { ExportButton } from "./backup";
import { TypedMonthForm } from "./typed-month";
import { Button, Card, Heading, Meter, Segments, TextButton, TYPES } from "./ui";
import type { Say, Update } from "./use-nudge";

export interface ScreenProps {
  state: NudgeState;
  today: string;
  update: Update;
  say: Say;
  month: string;
  setMonth: (month: string) => void;
}

/** A past month can be filled in entry by entry, or as one total for each category. */
export type MonthTab = "entries" | "totals";
const TABS: { id: MonthTab; name: string }[] = [
  { id: "entries", name: "Entries" },
  { id: "totals", name: "Month totals" },
];

export function MonthScreen(props: ScreenProps & { onAdd: (start: Draft) => void; tab: MonthTab; setTab: (tab: MonthTab) => void }) {
  const { state, today, update, say, month, onAdd, tab } = props;
  const now = monthOf(today);
  const current = month === now;
  const view = monthSpending(state, month);
  const { goal, waiting } = investing(state, month);
  const oneTotal = hasLimits(state) ? null : state.budget;
  const days = streak(state, today);
  const due = recapDue(state, today);
  /** A past month's recap, opened by hand. */
  const [recapOf, setRecapOf] = useState<string | null>(null);
  const shownRecap = recapOf === month ? month : current ? due : null;

  const unsaved = useRef(false);
  const leave = (then: () => void) => {
    if (unsaved.current && !window.confirm("Leave without saving these totals?")) return;
    unsaved.current = false;
    then();
  };
  const setMonth = (next: string) => leave(() => props.setMonth(next));
  const setTab = (next: MonthTab) => leave(() => props.setTab(next));

  const top = (
    <>
      <MonthArrows label={monthName(month)} back={month > monthOf(FIRST_DAY)} next={month < now} move={(by) => setMonth(addMonths(month, by))} />
      {!current && (
        <div className="-mt-3 mb-8">
          <Segments label="How to fill in this month" options={TABS} value={tab} onChange={setTab} />
        </div>
      )}
    </>
  );
  if (!current && tab === "totals") {
    return (
      <>
        {top}
        <TypedMonthForm key={month} {...props} setMonth={setMonth} onDirty={(dirty) => void (unsaved.current = dirty)} />
      </>
    );
  }
  return (
    <>
      {top}
      {shownRecap && (
        <Recap
          key={`recap ${shownRecap}`}
          state={state}
          month={shownRecap}
          onClose={() => {
            setRecapOf(null);
            if (shownRecap === due) update((s) => ({ ...s, recapSeen: due }));
          }}
        />
      )}

      <Kept view={view} current={current} />
      {!current && (
        <div className="mt-6 text-center">
          <Button primary={!view.source} onClick={() => onAdd({ date: monthEnd(`${month}-01`) })}>
            Add to {shortMonth(month)}
          </Button>
          {!view.source && (
            <p>
              <TextButton className="mt-1" onClick={() => setTab("totals")}>
                Add a whole month
              </TextButton>
            </p>
          )}
        </div>
      )}
      <dl className="mt-10 divide-y divide-line border-y border-line">
        <Row label="In" amount={view.earned} />
        <Row label="Spent" amount={view.spent} note={oneTotal ? `of ${exactMoney(oneTotal)}` : undefined}>
          {oneTotal ? <Meter used={view.spent} of={oneTotal} over={view.spent > oneTotal} /> : null}
        </Row>
        <Row label="Invested" amount={view.invested} note={goal > 0 ? `of ${exactMoney(goal)}` : undefined}>
          {goal > 0 && <Meter used={view.invested} of={goal} />}
        </Row>
      </dl>
      {current && <BudgetBars state={state} today={today} />}

      {current && waiting > 0 && (
        <Card className="settle mt-8">
          <p className="text-sm text-slate">Waiting to invest</p>
          <p className="mt-1 font-display text-3xl">
            <CountUp value={waiting} show={exactMoney} />
          </p>
          <p className="mt-2 text-sm text-slate">Skipped earlier, so it&apos;s set aside and not counted as money to spend.</p>
          <Button primary className="mt-4" onClick={() => onAdd({ segment: "invest", amount: waiting })}>
            Invest it
          </Button>
        </Card>
      )}
      {current && <GoalQuestions {...props} />}
      {current && backupDue(state, today) && (
        <Card className="mt-8">
          <p className="font-medium">Time for a backup</p>
          <p className="mb-4 mt-1 text-sm text-slate">
            {state.lastBackup ? `Your last one was ${shortDay(state.lastBackup)}.` : "You haven't made one yet."} Your numbers are only in this browser, so keep a copy.
          </p>
          <ExportButton {...props} />
        </Card>
      )}

      {view.source === "typed" && <TypedTotals {...props} onEdit={() => setTab("totals")} />}
      <Entries key={`entries ${month}`} {...props} />

      <div className="mt-8 flex flex-wrap items-center justify-between gap-x-4 text-sm text-slate">
        {current && days > 0 && (
          <p>
            {days} {days === 1 ? "day" : "days"} logged in a row
          </p>
        )}
        {!current && view.source && recapOf !== month && (
          <TextButton
            onClick={() => {
              setRecapOf(month);
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          >
            See {shortMonth(month)}&apos;s recap
          </TextButton>
        )}
        {!current && view.source && (
          <TextButton
            className="!text-clay"
            onClick={() => {
              if (!window.confirm(`Delete everything in ${monthName(month)}?`)) return;
              update((s, day) => deleteMonth(s, month, day));
              say(`Deleted everything in ${monthName(month)}.`, true);
            }}
          >
            Delete everything in {shortMonth(month)}
          </TextButton>
        )}
      </div>
    </>
  );
}

export function MonthArrows({ label, back, next, move }: { label: string; back: boolean; next: boolean; move: (by: 1 | -1) => void }) {
  const arrow = "flex h-11 w-11 items-center justify-center rounded-full font-display text-3xl leading-none text-moss hover:bg-moss/5 disabled:text-line";
  return (
    <div className="mb-8 mt-2 flex items-center justify-between">
      <button type="button" aria-label="Earlier" disabled={!back} onClick={() => move(-1)} className={cn(arrow, "-ml-3")}>
        ‹
      </button>
      <h1 aria-live="polite" className="font-display text-xl">
        {label}
      </h1>
      <button type="button" aria-label="Later" disabled={!next} onClick={() => move(1)} className={cn(arrow, "-mr-3")}>
        ›
      </button>
    </div>
  );
}

/** The ring shows the share of income that wasn't spent or invested. */
function Kept({ view, current }: { view: MonthSpending; current: boolean }) {
  const share = keptShare(view);
  const filled = Math.max(0, share ?? 0);
  const amount = view.earned ? view.saved : null;
  const note =
    view.earned === null || view.earned === 0
      ? view.source
        ? "No income added for this month yet."
        : current
          ? "Nothing here yet. Tap Add to start."
          : "Nothing here yet."
      : (view.saved ?? 0) < 0
        ? "More went out than came in."
        : view.aside > 0
          ? `Includes ${exactMoney(view.aside)} put into savings.`
          : null;
  return (
    <section aria-label="Kept" className="text-center">
      <div className="relative mx-auto h-52 w-52">
        <svg aria-hidden viewBox="0 0 100 100" className="h-full w-full -rotate-90">
          <circle cx="50" cy="50" r="45" fill="none" strokeWidth="5" className="stroke-line" />
          {filled > 0 && (
            <circle cx="50" cy="50" r="45" fill="none" strokeWidth="5" strokeLinecap="round" pathLength={100} strokeDasharray="100 100" strokeDashoffset={100 - filled} className="ring stroke-moss transition-[stroke-dashoffset] duration-700" />
          )}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <p className="font-display text-5xl leading-none">{share === null ? "–" : <CountUp value={share} show={(n) => `${n}%`} />}</p>
          <p className="mt-2 text-sm text-slate">of income kept</p>
        </div>
      </div>
      {amount !== null && (
        <p className="mt-5">
          <span className="font-display text-3xl">
            <CountUp value={amount} show={exactMoney} />
          </span>{" "}
          <span className="text-slate">kept</span>
        </p>
      )}
      {note && <p className="mt-2 text-sm text-slate">{note}</p>}
    </section>
  );
}

function Row({ label, amount, note, children }: { label: string; amount: number | null; note?: string; children?: React.ReactNode }) {
  return (
    <div className="py-4">
      <div className="flex items-baseline justify-between gap-3">
        <dt>{label}</dt>
        <dd className="text-right">
          <span className="font-display text-xl">{amount === null ? "–" : <CountUp value={amount} show={exactMoney} />}</span>
          {note && <span className="text-sm text-slate"> {note}</span>}
        </dd>
      </div>
      {children}
    </div>
  );
}

/** Goals whose day has come. Their money is held until answered. */
function GoalQuestions({ state, today, update, say }: ScreenProps) {
  return (
    <>
      {awaitingAnswer(state, today).map((goal) => {
        const answer = (happened: boolean) => {
          update((s, day) => answerGoal(s, goal.id, happened, day));
          say(happened ? `Added ${goal.name}, ${exactMoney(goal.amount)}.` : `Dropped ${goal.name}.`, true);
        };
        return (
          <Card key={goal.id} className="mt-8">
            <p className="font-medium">Did this happen?</p>
            <p className="mt-1 break-words text-sm text-slate">
              {goal.name}, {exactMoney(goal.amount)}, {shortDay(goal.date)}. If you already added it, choose No.
            </p>
            <div className="mt-4 flex gap-3">
              <Button primary onClick={() => answer(true)}>
                Yes
              </Button>
              <Button onClick={() => answer(false)}>No</Button>
            </div>
          </Card>
        );
      })}
    </>
  );
}

function Entries({ state, today, update, say, month }: ScreenProps) {
  const [editing, setEditing] = useState<string | null>(null);
  return (
    <>
      {entriesByDay(state, month, today).map((day) => (
        <section key={day.date} aria-label={day.label}>
          <Heading>{day.label}</Heading>
          <ul className="divide-y divide-line border-y border-line">
            {day.items.map((item) => {
              const { title, note } = entryText(state, item);
              const open = editing === item.id;
              return (
                <li key={item.id}>
                  <button type="button" aria-expanded={open} onClick={() => setEditing(open ? null : item.id)} className="flex min-h-14 w-full items-center gap-4 py-2.5 text-left">
                    <span className="min-w-0 flex-1">
                      <span className="block break-words">{title}</span>
                      {note && <span className={cn("block text-sm", item.unsorted ? "font-medium text-moss" : "text-slate")}>{note}</span>}
                    </span>
                    <span className={cn("shrink-0 tabular-nums", item.amount < 0 && "text-moss")}>{item.amount < 0 ? `+${exactMoney(-item.amount)}` : exactMoney(item.amount)}</span>
                    <span className="w-10 shrink-0 text-right text-sm font-medium text-moss">{open ? "Close" : "Edit"}</span>
                  </button>
                  {open && <EditEntry item={item} state={state} today={today} update={update} say={say} close={() => setEditing(null)} />}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </>
  );
}

/** A month from before Nudge that was typed in as totals. */
function TypedTotals({ state, month, onEdit }: ScreenProps & { onEdit: () => void }) {
  const typed = state.history.find((past) => past.month === month);
  // Entries added since count on top, and are in the list below.
  const rows = [
    ...[...state.incomes, { id: OTHER, name: "Other income" }].map(({ id, name }) => ({ id: `in-${id}`, name, amount: typed?.income?.[id], sign: "+" })),
    ...TYPES.flatMap(({ type }) => state.categories.filter((c) => c.type === type)).map(({ id, name }) => ({ id, name, amount: typed?.totals[id], sign: "" })),
  ].flatMap(({ id, name, amount, sign }) => (amount ? [{ id, name, text: `${sign}${exactMoney(amount)}` }] : []));
  const covered = state.log.some((l) => monthOf(l.date) === month && !l.onTop && !l.historyOnly);
  return (
    <section aria-label="Totals you typed">
      <Heading>Totals you typed</Heading>
      <ul className="divide-y divide-line border-y border-line">
        {rows.map(({ id, name, text }) => (
          <li key={id}>
            <button type="button" onClick={onEdit} className="flex min-h-12 w-full items-center gap-4 py-2 text-left">
              <span className="min-w-0 flex-1 break-words">{name}</span>
              <span className="shrink-0 tabular-nums">{text}</span>
              <span className="w-10 shrink-0 text-right text-sm font-medium text-moss">Edit</span>
            </button>
          </li>
        ))}
      </ul>
      {covered && <p className="mt-2 text-sm text-slate">These stand for the whole month, so older entries below aren&apos;t added on top.</p>}
    </section>
  );
}
