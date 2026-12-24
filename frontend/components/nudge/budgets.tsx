"use client";

import { useState } from "react";
import { cn } from "@/lib/format";
import { saveCategory, setBudget } from "@/lib/nudge/actions";
import { billsIn, budgetable, budgets, hasLimits } from "@/lib/nudge/budgets";
import { usualMonth } from "@/lib/nudge/categories";
import { exactMoney } from "@/lib/nudge/money";
import type { NudgeState } from "@/lib/nudge/state";
import { parseMoney } from "@/lib/student-plan";
import type { ListProps } from "./repeats";
import { AMOUNT_ERROR, Button, Heading, Meter, PER_TEXT, SavedAmount, SelectField, TextField } from "./ui";

/** One bar for each limit, then the bills. Nothing without limits. */
export function BudgetBars({ state, today }: { state: NudgeState; today: string }) {
  const found = budgets(state, today);
  if (!found) return null;
  return (
    <section aria-label="Budgets">
      <Heading>Budgets</Heading>
      <ul className="space-y-6">
        {found.rows.map((row) => (
          <li key={row.id}>
            <div className="flex items-baseline justify-between gap-4">
              <span className="min-w-0 break-words">{row.name}</span>
              <span className="shrink-0 text-sm tabular-nums text-slate">{row.amount}</span>
            </div>
            <Meter used={row.used} of={row.of} over={row.look === "over"} gray={row.look === "paid"} />
            <p className={cn("mt-1.5 text-sm", row.look === "over" ? "font-medium text-amber" : "text-slate")}>{row.note}</p>
          </li>
        ))}
      </ul>
      <p className="mt-6 border-t border-line pt-4">
        All budgets this month: <span className="tabular-nums">{exactMoney(found.used)}</span> of <span className="tabular-nums">{exactMoney(found.of)}</span>
      </p>
      {found.typedWeekly && <p className="mt-1 text-sm text-slate">Whole-month totals count here, but not in the weekly bars.</p>}
    </section>
  );
}

/** Asked once, at the end of setup. Every amount is optional. */
export function LimitQuestion({ state, onDone }: { state: NudgeState; onDone: (limits: Record<string, number>) => void }) {
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [tried, setTried] = useState(false);
  const amount = (id: string) => (typed[id]?.trim() ? parseMoney(typed[id]) : 0);
  const list = budgetable(state);
  const save = (event: React.FormEvent) => {
    event.preventDefault();
    if (list.some(({ id }) => amount(id) === null)) return setTried(true);
    onDone(Object.fromEntries(list.map(({ id }) => [id, amount(id)!] as const).filter(([, value]) => value > 0)));
  };
  return (
    <form onSubmit={save} noValidate aria-label="Spending limits">
      <h1 className="mt-6 font-display text-4xl leading-tight">Want spending limits?</h1>
      <p className="mt-3 text-slate">The most you want to spend on each in a month. Fill in any you like, or none. You can change them in Settings.</p>
      <div className="mt-8 grid grid-cols-2 gap-3">
        {list.map(({ id, name }) => (
          <TextField key={id} label={name} inputMode="decimal" maxLength={14} placeholder="No limit" value={typed[id] ?? ""} error={tried && amount(id) === null ? AMOUNT_ERROR : null} onChange={(value) => setTyped({ ...typed, [id]: value })} />
        ))}
      </div>
      <Button primary type="submit" className="mt-6 w-full">
        Save limits
      </Button>
      <Button className="mt-3 w-full" onClick={() => onDone({})}>
        No limits
      </Button>
    </form>
  );
}

/** An optional limit for each category. */
export function BudgetSettings({ state, update }: Pick<ListProps, "state" | "update">) {
  const set = hasLimits(state);
  return (
    <>
      <p className="mb-4 text-sm text-slate">Leave one empty to only track it. Weekly limits start again on Monday, monthly ones on the 1st.</p>
      <ul className="space-y-4">
        {budgetable(state).map((category) => {
          const per = category.per === "week" ? "week" : "month";
          const fixed = billsIn(state, category.id);
          const save = (amount: number) => update((s, day) => saveCategory(s, { ...category, amount, per }, day));
          return (
            <li key={category.id}>
              <div className="grid grid-cols-[1fr_9rem] items-end gap-3">
                <SavedAmount label={category.name} value={category.amount || null} placeholder="No limit" zeroClears onSave={save} onClear={() => save(0)} />
                <SelectField label={`${category.name} limit is for`} hideLabel value={per} options={{ week: "a week", month: "a month" }} onChange={(next) => update((s, day) => saveCategory(s, { ...category, per: next }, day))} />
              </div>
              {fixed.length > 0 && <p className="mt-1.5 text-sm text-slate">Doesn&apos;t include {fixed.map((b) => `${b.name}, ${exactMoney(b.amount)} a ${PER_TEXT[b.per]}`).join(", or ")}. That has its own bar.</p>}
            </li>
          );
        })}
      </ul>
      <div className="mt-6 border-t border-line pt-4">
        {set ? (
          <>
            <p className="flex justify-between gap-4">
              Monthly total <span className="font-display text-xl">{exactMoney(usualMonth(state).spent)}</span>
            </p>
            <p className="mt-1 text-sm text-slate">Limits and repeating payments together. A weekly one counts for about 4.3 weeks.</p>
          </>
        ) : (
          <SavedAmount label="Or one total for the whole month (optional)" value={state.budget ?? null} placeholder="No limit" zeroClears onSave={(budget) => update((s, day) => setBudget(s, budget, day))} onClear={() => update((s, day) => setBudget(s, null, day))} />
        )}
      </div>
    </>
  );
}
