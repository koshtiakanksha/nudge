"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/format";
import { answerGoal } from "@/lib/nudge/actions";
import { monthEnd, shortDay } from "@/lib/nudge/dates";
import { FIRST_DAY } from "@/lib/nudge/entry";
import { addMonths, deletePastMonth, monthName, monthOf, monthSpending, monthView, type MonthSpending } from "@/lib/nudge/history";
import { investing } from "@/lib/nudge/invest";
import { exactMoney } from "@/lib/nudge/money";
import { entriesByDay, entryText, keptShare, recapDue, shortMonth, streak } from "@/lib/nudge/month-view";
import { awaitingAnswer } from "@/lib/nudge/schedule";
import { backupDue, type NudgeState } from "@/lib/nudge/state";
import type { Draft } from "./add-screen";
import { CountUp } from "./count-up";
import { EditEntry } from "./edit-entry";
import { Recap } from "./recap";
import { ExportButton } from "./backup";
import { TypedMonthForm } from "./typed-month";
import { Button, Card, Heading, Meter, TextButton } from "./ui";
import type { Say, Update } from "./use-nudge";

export interface ScreenProps {
  state: NudgeState;
  today: string;
  update: Update;
  say: Say;
  month: string;
  setMonth: (month: string) => void;
}

export function MonthScreen(props: ScreenProps & { onAdd: (start: Draft) => void }) {
  const { state, today, update, month, setMonth, onAdd } = props;
  const now = monthOf(today);
  const current = month === now;
  const view = monthSpending(state, month);
  const { goal, waiting } = investing(state, month);
  const days = streak(state, today);
  const due = recapDue(state, today);
  /** A past month's recap, opened by hand. */
  const [recapOf, setRecapOf] = useState<string | null>(null);
  const [typing, setTyping] = useState(false);
  const shownRecap = recapOf === month ? month : current ? due : null;

  const type = () => {
    setTyping(true);
    window.scrollTo(0, 0);
  };
  useEffect(() => setTyping(false), [month]); // such as from This month in the bar

  if (typing) {
    return (
      <TypedMonthForm
        {...props}
        first={month}
        onClose={(saved) => {
          setTyping(false);
          if (saved) setMonth(saved);
          window.scrollTo(0, 0);
        }}
      />
    );
  }
  return (
    <>
      <MonthArrows label={monthName(month)} back={month > monthOf(FIRST_DAY)} next={month < now} move={(by) => setMonth(addMonths(month, by))} />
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
      {!current && !view.source && (
        <div className="mt-6 flex flex-col items-center gap-1">
          <Button primary onClick={() => onAdd({ date: monthEnd(`${month}-01`) })}>
            Add to {shortMonth(month)}
          </Button>
          <TextButton onClick={type}>Add a whole month</TextButton>
        </div>
      )}
      <dl className="mt-10 divide-y divide-line border-y border-line">
        <Row label="In" amount={view.earned} />
        <Row label="Spent" amount={view.spent} note={state.budget ? `of ${exactMoney(state.budget)}` : undefined}>
          {state.budget ? <Meter used={view.spent} of={state.budget} over={view.spent > state.budget} /> : null}
        </Row>
        <Row label="Invested" amount={view.invested} note={goal > 0 ? `of ${exactMoney(goal)}` : undefined}>
          {goal > 0 && <Meter used={view.invested} of={goal} />}
        </Row>
      </dl>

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

      {view.source === "typed" && <TypedTotals {...props} onEdit={type} />}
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
function TypedTotals({ state, month, update, say, onEdit }: ScreenProps & { onEdit: () => void }) {
  const view = monthView(state, month);
  const rows = [
    ...view.income.map((r) => ({ id: `in-${r.id}`, name: r.name, text: `+${exactMoney(r.amount)}` })),
    ...[...view.spending, ...view.investing, ...view.saving].filter((r) => r.used !== 0).map((r) => ({ id: r.category.id, name: r.category.name, text: exactMoney(r.used) })),
  ];
  const covered = state.log.some((l) => monthOf(l.date) === month && !l.onTop && !l.historyOnly);
  return (
    <section aria-label="Totals you typed">
      <Heading>Totals you typed</Heading>
      <ul className="divide-y divide-line border-y border-line">
        {rows.map(({ id, name, text }) => (
          <li key={id} className="flex justify-between gap-4 py-3">
            <span className="min-w-0 break-words">{name}</span>
            <span className="shrink-0 tabular-nums">{text}</span>
          </li>
        ))}
      </ul>
      {covered && <p className="mt-2 text-sm text-slate">These stand for the whole month, so older entries below aren&apos;t added on top.</p>}
      <div className="flex gap-5">
        <TextButton onClick={onEdit}>Edit totals</TextButton>
        <TextButton
          onClick={() => {
            update((s) => deletePastMonth(s, month));
            say(`Deleted the totals for ${monthName(month)}.`, true);
          }}
        >
          Delete totals
        </TextButton>
      </div>
    </section>
  );
}
