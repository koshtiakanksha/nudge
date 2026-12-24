"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { bankMoney, changeStore, editPlan, finishSetup, forgetStore, saveCategory, setBankMoney, setCardOwed, setInvestGoal } from "@/lib/nudge/actions";
import { activeCategories, activeIncomes, isAutomatic, loggable, usualMonth } from "@/lib/nudge/categories";
import { hasLimits } from "@/lib/nudge/budgets";
import { isDate, shortDay } from "@/lib/nudge/dates";
import { monthName, monthOf, monthsToAdd } from "@/lib/nudge/history";
import { investing } from "@/lib/nudge/invest";
import { exactMoney } from "@/lib/nudge/money";
import { blankState, deleteOldCopy, type NudgeState } from "@/lib/nudge/state";
import { addDays } from "@/lib/runway";
import { ExportButton, ImportButton } from "./backup";
import { BankMatch } from "./bank-match";
import { BudgetSettings, LimitQuestion } from "./budgets";
import { Categories } from "./categories";
import { Goals } from "./goals";
import { HomeScreenGuide } from "./home-screen-guide";
import { Repeats, type ListProps } from "./repeats";
import { Button, Card, SavedAmount, SelectField, TextButton, TextField } from "./ui";
import type { Update } from "./use-nudge";

const MAX_DAYS = 731;

interface Props extends ListProps {
  canSave: boolean;
  replace: (state: NudgeState) => void;
  /** Opens a month's totals. */
  onMonth: (month: string) => void;
}

/** The first screen: only what the forecast can't do without. Then one optional question. */
export function Welcome({ state, today, update, replace, say, onDone }: Omit<Props, "canSave" | "onMonth"> & { onDone: () => void }) {
  // $0 is a real balance, so blank only means "not entered yet".
  const [entered, setEntered] = useState(bankMoney(state) !== 0);
  const [missing, setMissing] = useState(false);
  const [asking, setAsking] = useState(false);
  const start = () => {
    if (!entered) return setMissing(true);
    setAsking(true);
    window.scrollTo(0, 0);
  };
  const finish = (limits: Record<string, number>) => {
    update((s, day) => finishSetup(s.categories.reduce((next, c) => (limits[c.id] ? saveCategory(next, { ...c, amount: limits[c.id] }, day) : next), s), day));
    onDone();
  };
  if (asking) return <LimitQuestion state={state} onDone={finish} />;
  return (
    <>
      <h1 className="mt-6 font-display text-4xl leading-tight">See what you keep each month.</h1>
      <p className="mt-3 text-slate">Two answers and you&apos;re in. No account and no bank login. Everything stays in this browser.</p>
      <div className="mt-8 grid grid-cols-2 gap-3">
        <SavedAmount
          label="Money in bank now"
          value={entered ? bankMoney(state) : null}
          allowNegative
          onSave={(bank) => {
            setEntered(true);
            setMissing(false);
            update((s, day) => setBankMoney(s, bank, day));
          }}
        />
        <EndDate state={state} today={today} update={update} label="Look ahead to" />
      </div>
      <Button primary className="mt-5 w-full" onClick={start}>
        Start
      </Button>
      {missing && !entered && (
        <p role="alert" className="mt-2 text-sm text-clay">
          Add the money in your bank first.
        </p>
      )}
      <div className="mt-10">
        <HomeScreenGuide hasNumbers={entered} />
      </div>
      <Card className="mt-4">
        <p className="mb-3 text-sm text-slate">Have a backup from another device?</p>
        <ImportButton hasData={entered} replace={replace} say={say} />
      </Card>
      <Links />
    </>
  );
}

export function SettingsScreen({ state, today, canSave, update, replace, say, onMonth }: Props) {
  const lists = { state, today, update, say };
  const { goal, waiting } = investing(state, monthOf(today));
  const repeats = activeIncomes(state).length + activeCategories(state).filter(isAutomatic).length;
  const names = Object.keys(state.learned).length;
  const [next] = monthsToAdd(state, today);
  return (
    <>
      <h1 className="mb-6 mt-4 font-display text-3xl">Settings</h1>

      <Card className="grid grid-cols-2 gap-3">
        <SavedAmount
          label="Monthly invest goal"
          value={goal || null}
          onSave={(amount) => update((s, day) => setInvestGoal(s, amount, day))}
          onClear={() => update((s, day) => setInvestGoal(s, 0, day))}
        />
        <p className="col-span-2 text-sm text-slate">Optional. What you don&apos;t invest waits for the next month.</p>
        {waiting > 0 && (
          <TextButton
            className="col-span-2 justify-self-start text-left"
            onClick={() => {
              update((s, day) => setInvestGoal(s, goal, day, true));
              say(`Let go of ${exactMoney(waiting)}.`, true);
            }}
          >
            Let go of the {exactMoney(waiting)} waiting to invest
          </TextButton>
        )}
      </Card>

      <div className="mt-6 divide-y divide-line border-y border-line">
        <Section title="Budgets" value={hasLimits(state) ? `${exactMoney(usualMonth(state).spent)} a month` : state.budget ? `${exactMoney(state.budget)} a month` : "None"}>
          <BudgetSettings {...lists} />
        </Section>
        <Section title="Money now" value={exactMoney(bankMoney(state))}>
          <div className="grid grid-cols-2 gap-3">
            <SavedAmount label="Money in bank" value={bankMoney(state)} allowNegative onSave={(bank) => update((s, day) => setBankMoney(s, bank, day))} />
            <SavedAmount
              label="Card owed (optional)"
              value={state.cardOwed}
              onSave={(owed) => update((s, day) => setCardOwed(s, owed, day))}
              onClear={() => update((s, day) => setCardOwed(s, null, day))}
            />
            {state.cardOwed !== null && (
              <p className="col-span-2 text-sm text-slate">
                What you owe counts as already spent, so {exactMoney(state.balance)} is yours. Don&apos;t add card payments as entries, or they count twice.
              </p>
            )}
          </div>
          <h3 className="mb-2 mt-6 font-medium">Match your bank</h3>
          <BankMatch {...lists} />
        </Section>
        <Section title="Forecast until" value={shortDay(state.end)}>
          <EndDate state={state} today={today} update={update} label="Date" />
        </Section>
        <Section title="Repeats" value={String(repeats)}>
          <Repeats {...lists} />
        </Section>
        <Section title="Categories" value={String(state.categories.filter((c) => !c.removed && !c.next).length)}>
          <Categories {...lists} />
        </Section>
        <Section title="Saving up for" value={String(state.goals.length)}>
          <Goals {...lists} />
        </Section>
        <Section title="Past months" value={String(state.history.length)}>
          <p className="text-sm text-slate">Type one total for each category instead of every entry. They add to any entries the month has.</p>
          <ul className="my-2 divide-y divide-line">
            {[...state.history].reverse().map(({ month }) => (
              <li key={month}>
                <button type="button" onClick={() => onMonth(month)} className="flex min-h-11 w-full items-center justify-between gap-4 py-2 text-left">
                  {monthName(month)} <span className="text-sm text-slate">Edit</span>
                </button>
              </li>
            ))}
          </ul>
          {next && <Button onClick={() => onMonth(next)}>Add whole month</Button>}
        </Section>
        {names > 0 && (
          <Section title="Remembered stores" value={String(names)}>
            <Stores {...lists} />
          </Section>
        )}
      </div>

      <Card className="mt-6">
        <h2 className="font-medium">Backup</h2>
        <p className="mt-1 text-sm text-slate">
          {canSave
            ? "Everything is saved in this browser only, and a browser can clear it. Export a file now and then, or to move to another device."
            : "This browser isn't letting us save, so export a file before you leave."}
          {state.lastBackup && ` Last exported ${state.lastBackup === today ? "today" : shortDay(state.lastBackup)}.`}
        </p>
        <div className="mt-4 grid grid-cols-2 items-start gap-3">
          <ExportButton {...lists} />
          <ImportButton hasData replace={replace} say={say} />
        </div>
      </Card>
      <div className="mt-4">
        <HomeScreenGuide hasNumbers />
      </div>
      <Links />
      <TextButton
        className="!font-normal !text-slate"
        onClick={() => {
          if (!window.confirm("Delete everything and start over? This can't be undone.")) return;
          deleteOldCopy();
          replace(blankState(today));
          window.scrollTo(0, 0);
        }}
      >
        Start over (deletes everything)
      </TextButton>
    </>
  );
}

function Section({ title, value, children }: { title: string; value: string; children: React.ReactNode }) {
  return (
    <details>
      <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 [&::-webkit-details-marker]:hidden">
        <h2>{title}</h2>
        <span className="text-slate">{value}</span>
      </summary>
      <div className="pb-6 pt-1">{children}</div>
    </details>
  );
}

function Links() {
  const link = "inline-flex h-11 items-center text-slate underline-offset-4 hover:underline";
  return (
    <p className="mt-6 flex flex-wrap gap-x-5 text-sm">
      <Link href="/quick" className={link}>
        Just a quick answer
      </Link>
      <Link href="/privacy" className={link}>
        Privacy
      </Link>
      <Link href="/login" className={link}>
        Earlier version with accounts
      </Link>
    </p>
  );
}

function EndDate({ state, today, update, label }: { state: NudgeState; today: string; update: Update; label: string }) {
  const [text, setText] = useState(state.end);
  useEffect(() => setText(state.end), [state.end]);
  const last = addDays(today, MAX_DAYS);
  const problem = (date: string) =>
    !isDate(date) ? "Pick a date." : date < today ? "That date has passed. Pick a new one." : date > last ? "Pick a date within two years." : null;
  return (
    <TextField
      label={label}
      type="date"
      min={today}
      max={last}
      value={text}
      error={problem(text)}
      onChange={(end) => {
        setText(end);
        if (!problem(end)) update((s, day) => editPlan(s, { end }, day));
      }}
    />
  );
}

/** Which category each store goes to, as picked by the user. */
export function Stores({ state, update, say }: Omit<ListProps, "today">) {
  const names = Object.keys(state.learned).sort();
  const options = Object.fromEntries(loggable(state).map((c) => [c.id, c.name]));
  return (
    <>
      <p className="mb-4 text-sm text-slate">Where Nudge puts each one when you add a purchase. Past purchases stay where they are.</p>
      <ul className="space-y-3">
        {names.map((name) => (
          <li key={name} className="flex items-end gap-2">
            <div className="min-w-0 flex-1">
              <SelectField
                label={name}
                value={state.learned[name]}
                options={options[state.learned[name]] ? options : { [state.learned[name]]: "Ask me", ...options }}
                onChange={(category) => {
                  update((s) => changeStore(s, name, category));
                  say(`${name} now goes to ${options[category]}.`, true);
                }}
              />
            </div>
            <TextButton
              aria-label={`Forget ${name}`}
              onClick={() => {
                update((s) => forgetStore(s, name));
                say(`Forgot ${name}.`, true);
              }}
            >
              Forget
            </TextButton>
          </li>
        ))}
      </ul>
    </>
  );
}
