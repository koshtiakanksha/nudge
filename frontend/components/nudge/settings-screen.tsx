"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { bankMoney, changeStore, editPlan, finishSetup, forgetStore, setBankMoney, setCardOwed, setFixed } from "@/lib/nudge/actions";
import { activeCategories, activeIncomes, isAutomatic, loggable } from "@/lib/nudge/categories";
import { isDate, shortDay } from "@/lib/nudge/dates";
import { fixedCategories, isFixed } from "@/lib/nudge/fixed";
import { exactMoney } from "@/lib/nudge/money";
import { blankState, deleteOldCopy, OTHER, type NudgeState } from "@/lib/nudge/state";
import { addDays } from "@/lib/runway";
import { ExportButton, ImportButton } from "./backup";
import { BankMatch } from "./bank-match";
import { Categories } from "./categories";
import { Goals } from "./goals";
import { HomeScreenGuide } from "./home-screen-guide";
import { Income } from "./income";
import { Repeats, type ListProps } from "./repeats";
import { Button, Card, SavedAmount, Segments, SelectField, TextButton, TextField } from "./ui";
import type { Update } from "./use-nudge";

const MAX_DAYS = 731;

interface Props extends ListProps {
  canSave: boolean;
  replace: (state: NudgeState) => void;
  /** Given the first time, when this is the home page: what to do once it's filled in. */
  onStart?: () => void;
}

/** One page for everything that's set once. New people start here, with only the parts they need. */
export function SettingsScreen({ state, today, canSave, update, replace, say, onStart }: Props) {
  const lists = { state, today, update, say };
  const first = onStart !== undefined;
  // $0 is a real balance, so blank only means "not entered yet".
  const [entered, setEntered] = useState(!first || bankMoney(state) !== 0);
  const [problem, setProblem] = useState<string | null>(null);
  const page = useRef<HTMLDivElement>(null);
  const repeats = activeIncomes(state).filter((i) => i.frequency === "once").length + activeCategories(state).filter(isAutomatic).length;
  const names = Object.keys(state.learned).length;

  const start = () => {
    const wrong = page.current?.querySelector<HTMLInputElement>('input[aria-invalid="true"]');
    if (wrong || !entered) {
      setProblem(wrong ? "Something's missing in the selected box. Fill it in, or remove that row with ×." : "Add the money in your bank first.");
      return (wrong ?? page.current?.querySelector("input"))?.focus();
    }
    update(finishSetup);
    onStart?.();
  };

  return (
    <div ref={page} onChange={() => setProblem(null)} className={first ? "pb-10" : undefined}>
      <h1 className="mt-4 font-display text-3xl">{first ? "Set up Nudge" : "Settings"}</h1>
      {first && <p className="mt-2 text-slate">Only the money in your bank is needed. No account and no bank login. What you type stays in this browser.</p>}

      <div className="mt-6 grid grid-cols-2 items-end gap-3">
        <SavedAmount
          label="Money in bank"
          value={entered ? bankMoney(state) : null}
          allowNegative
          onSave={(bank) => {
            setEntered(true);
            update((s, day) => setBankMoney(s, bank, day));
          }}
        />
        <SavedAmount
          label="Card owed (optional)"
          value={state.cardOwed}
          onSave={(owed) => update((s, day) => setCardOwed(s, owed, day))}
          onClear={() => update((s, day) => setCardOwed(s, null, day))}
        />
        {state.cardOwed !== null && entered && (
          <p className="col-span-2 text-sm text-slate">
            What you owe counts as already spent, so {exactMoney(state.balance)} is yours. Don&apos;t add card payments as entries, or they count twice.
          </p>
        )}
      </div>

      <h2 className="mb-1 mt-10 font-display text-xl">Income</h2>
      <Income {...lists} />

      <h2 className="mb-1 mt-10 font-display text-xl">Categories and budgets</h2>
      <Categories {...lists} />

      {first ? (
        <Card className="mt-10">
          <p className="mb-3 text-sm text-slate">Have a backup from another device?</p>
          <ImportButton hasData={entered} replace={replace} say={say} />
        </Card>
      ) : (
        <div className="mt-10 divide-y divide-line border-y border-line">
          <Section title="Repeats" value={String(repeats)}>
            <Repeats {...lists} />
          </Section>
          <Section title="Fixed costs" value={String(fixedCategories(state, today).length)}>
            <FixedCosts {...lists} />
          </Section>
          <Section title="Saving up for" value={String(state.goals.length)}>
            <Goals {...lists} />
          </Section>
          <Section title="Forecast until" value={shortDay(state.end)}>
            <EndDate state={state} today={today} update={update} label="Date" />
          </Section>
          <Section title="Match your bank" value={state.lastMatch ? (state.lastMatch === today ? "Today" : shortDay(state.lastMatch)) : "Never"}>
            <BankMatch {...lists} />
          </Section>
          {names > 0 && (
            <Section title="Remembered stores" value={String(names)}>
              <Stores {...lists} />
            </Section>
          )}
          <Section title="Backup" value={!canSave ? "Needed" : state.lastBackup ? (state.lastBackup === today ? "Today" : shortDay(state.lastBackup)) : "Never"}>
            <p className="text-sm text-slate">
              {canSave
                ? "Everything is saved in this browser only, and a browser can clear it. Export a file now and then, or to move to another device."
                : "This browser isn't letting us save, so export a file before you leave."}
            </p>
            <div className="mt-4 grid grid-cols-2 items-start gap-3">
              <ExportButton {...lists} />
              <ImportButton hasData replace={replace} say={say} />
            </div>
          </Section>
        </div>
      )}

      <div className="mt-6">
        <HomeScreenGuide hasNumbers={!first} />
      </div>
      <Links />
      {first ? (
        <div className="fixed inset-x-0 bottom-0 border-t border-line bg-paper pb-[env(safe-area-inset-bottom)]">
          <div className="mx-auto max-w-lg px-5 py-3">
            {problem && (
              <p role="alert" className="mb-2 text-sm text-clay">
                {problem}
              </p>
            )}
            <Button primary className="w-full" onClick={start}>
              Start
            </Button>
          </div>
        </div>
      ) : (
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
      )}
    </div>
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

const COSTS = [
  { id: "fixed", name: "Fixed" },
  { id: "flexible", name: "Flexible" },
] as const;

/** What Nudge made of each category, and a way to change it. */
export function FixedCosts({ state, today, update }: Omit<ListProps, "say">) {
  return (
    <>
      <p className="mb-4 text-sm text-slate">Nudge works this out by itself, and never suggests spending less on fixed ones. Change any it got wrong.</p>
      <ul className="space-y-3">
        {loggable(state)
          .filter((c) => c.type === "spending" && c.id !== OTHER)
          .map((c) => (
            <li key={c.id} className="grid grid-cols-[minmax(0,1fr)_11.5rem] items-center gap-3">
              <span className="break-words">{c.name}</span>
              <span className="text-sm">
                <Segments label={`${c.name}: fixed or flexible`} options={[...COSTS]} value={isFixed(state, c, today) ? "fixed" : "flexible"} onChange={(cost) => update((s, day) => setFixed(s, c.id, cost === "fixed", day))} />
              </span>
            </li>
          ))}
      </ul>
    </>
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
