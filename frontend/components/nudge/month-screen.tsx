"use client";

import { Fragment, useRef, useState } from "react";
import { cn } from "@/lib/format";
import { answerGoal, bankMoney, deleteMonth } from "@/lib/nudge/actions";
import { hasLimits } from "@/lib/nudge/budgets";
import { monthEnd, shortDay } from "@/lib/nudge/dates";
import { FIRST_DAY } from "@/lib/nudge/entry";
import { addMonths, monthName, monthOf, monthSpending, type MonthSpending } from "@/lib/nudge/history";
import { investing } from "@/lib/nudge/invest";
import { exactMoney } from "@/lib/nudge/money";
import { entriesByDay, entryText, recapDue, shortMonth, streak } from "@/lib/nudge/month-view";
import { awaitingAnswer } from "@/lib/nudge/schedule";
import { backupDue, OTHER, type NudgeState } from "@/lib/nudge/state";
import type { Draft } from "./add-screen";
import { BudgetBars } from "./budgets";
import { EditEntry } from "./edit-entry";
import { Recap } from "./recap";
import { ExportButton } from "./backup";
import { TypedMonthForm } from "./typed-month";
import { Button, Card, Heading, Meter, TextButton, TYPES } from "./ui";
import type { Say, Update } from "./use-nudge";

export interface ScreenProps {
  state: NudgeState;
  today: string;
  update: Update;
  say: Say;
  month: string;
  setMonth: (month: string) => void;
}

export function MonthScreen(props: ScreenProps & { onAdd: (start: Draft) => void; whole: boolean; setWhole: (whole: boolean) => void }) {
  const { state, today, update, say, month, onAdd, whole } = props;
  const now = monthOf(today);
  const current = month === now;
  const view = monthSpending(state, month);
  const typed = state.history.some((past) => past.month === month);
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
  const setWhole = (next: boolean) => leave(() => props.setWhole(next));

  const top = <MonthArrows label={monthName(month)} back={month > monthOf(FIRST_DAY)} next={month < now} move={(by) => setMonth(addMonths(month, by))} />;
  if (whole) {
    return (
      <>
        {top}
        <TypedMonthForm key={month} {...props} setMonth={setMonth} onDirty={(dirty) => void (unsaved.current = dirty)} close={() => setWhole(false)} />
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

      <Summary state={state} view={view} month={month} current={current} />
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        {!current && (
          <Button primary={!view.source} onClick={() => onAdd({ date: monthEnd(`${month}-01`) })}>
            Add to {shortMonth(month)}
          </Button>
        )}
        <Button onClick={() => setWhole(true)}>{typed ? "Edit" : "Add"} whole month</Button>
      </div>
      {(oneTotal || goal > 0) && (
        <div className="mt-8 space-y-5">
          {oneTotal ? <Progress label="Budget" used={view.spent} of={oneTotal} over={view.spent > oneTotal} /> : null}
          {goal > 0 && <Progress label="Invest goal" used={view.invested} of={goal} />}
        </div>
      )}
      {current && <BudgetBars state={state} today={today} />}

      {current && waiting > 0 && (
        <Card className="settle mt-8">
          <p className="text-sm text-slate">Waiting to invest</p>
          <p className="mt-1 font-display text-3xl">{exactMoney(waiting)}</p>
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

      {typed && <TypedTotals {...props} onEdit={() => setWhole(true)} />}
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

/** What's in the bank now, and what the month came to. */
function Summary({ state, view, month, current }: { state: NudgeState; view: MonthSpending; month: string; current: boolean }) {
  const { source, earned, spent, invested, saved, aside } = view;
  const parts = [earned === null && source ? null : `In ${exactMoney(earned ?? 0)}`, `Out ${exactMoney(spent)}`, `Invested ${exactMoney(invested)}`].filter((part) => part !== null);
  const notes = [
    !source ? (current ? "Nothing here yet. Tap Add to start." : "Nothing here yet.") : null,
    source && earned === null ? "Add what came in to see what was left over." : null,
    source && earned === 0 ? "No income added for this month yet." : null,
    saved !== null && saved >= 0 && aside > 0 ? `Includes ${exactMoney(aside)} put into savings.` : null,
  ].filter((note) => note !== null);
  return (
    <section aria-label="Summary" className="text-center">
      {current && (
        <div className="mb-6">
          <p className="text-slate">In your bank:</p>
          <p className="mt-1 break-words font-display text-5xl leading-tight">{exactMoney(bankMoney(state))}</p>
          {!!state.cardOwed && <p className="mt-1 text-sm text-slate">You owe {exactMoney(state.cardOwed)} of it on your card.</p>}
        </div>
      )}
      <p>
        {current ? "This month" : shortMonth(month)}:{" "}
        {parts.map((part, i) => (
          <Fragment key={part}>
            {i > 0 && " · "}
            <span className="whitespace-nowrap tabular-nums">{part}</span>
          </Fragment>
        ))}
      </p>
      {source && saved !== null && (
        <p className={cn("mt-2 font-display text-2xl", saved < 0 ? "text-amber" : "text-moss")}>{saved < 0 ? `${exactMoney(-saved)} short ${current ? "this month" : `in ${shortMonth(month)}`}` : `${exactMoney(saved)} left over`}</p>
      )}
      {notes.map((note) => (
        <p key={note} className="mt-2 text-sm text-slate">
          {note}
        </p>
      ))}
    </section>
  );
}

/** How far along a budget or goal is. */
function Progress({ label, used, of, over }: { label: string; used: number; of: number; over?: boolean }) {
  return (
    <div>
      <p className="flex items-baseline justify-between gap-4">
        <span>{label}</span>
        <span className="text-sm tabular-nums text-slate">
          {exactMoney(used)} of {exactMoney(of)}
        </span>
      </p>
      <Meter used={used} of={of} over={over} />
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

/** One total for each category, added to the month's entries. */
function TypedTotals({ state, month, onEdit }: ScreenProps & { onEdit: () => void }) {
  const typed = state.history.find((past) => past.month === month);
  const rows = [
    ...[...state.incomes, { id: OTHER, name: "Other income" }].map(({ id, name }) => ({ id: `in-${id}`, name, amount: typed?.income?.[id], sign: "+" })),
    ...TYPES.flatMap(({ type }) => state.categories.filter((c) => c.type === type)).map(({ id, name }) => ({ id, name, amount: typed?.totals[id], sign: "" })),
  ].flatMap(({ id, name, amount, sign }) => (amount ? [{ id, name, text: `${sign}${exactMoney(amount)}` }] : []));
  const covered = state.log.some((l) => monthOf(l.date) === month && l.inTotal);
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
      {covered && <p className="mt-2 text-sm text-slate">Entries marked &quot;Already in the total&quot; aren&apos;t added again.</p>}
    </section>
  );
}
