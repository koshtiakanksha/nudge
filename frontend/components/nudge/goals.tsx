"use client";

import { useState } from "react";
import { cn } from "@/lib/format";
import { removeGoal, saveGoal } from "@/lib/nudge/actions";
import { isDate, shortDay } from "@/lib/nudge/dates";
import { exactMoney, money } from "@/lib/nudge/money";
import { setAsidePerWeek } from "@/lib/nudge/plan-view";
import { planEnd } from "@/lib/nudge/schedule";
import { newId, type Goal, type NudgeState } from "@/lib/nudge/state";
import { addDays } from "@/lib/runway";
import { parseMoney } from "@/lib/student-plan";
import type { ListProps } from "./repeats";
import { AMOUNT_ERROR, Button, TextField } from "./ui";

const dateError = (date: string, state: NudgeState, today: string) => {
  const end = planEnd(state, today);
  if (!isDate(date) || date <= today) return "Pick a date after today.";
  return date > end ? `Pick a date by ${shortDay(end)}, when your plan ends.` : null;
};

/** Something to save up for by a date. Tap one to change it. */
export function Goals(props: ListProps) {
  const { state, today } = props;
  const [open, setOpen] = useState<string | null>(null);
  return (
    <>
      {state.goals.length === 0 ? (
        <p className="text-sm text-slate">Money for a goal is held back in the forecast until its day.</p>
      ) : (
        <ul className="divide-y divide-line">
          {state.goals.map((goal) => (
            <li key={goal.id}>
              <button
                type="button"
                aria-expanded={open === goal.id}
                onClick={() => setOpen(open === goal.id ? null : goal.id)}
                className="flex min-h-11 w-full items-center gap-3 py-2 text-left"
              >
                <span className="min-w-0 flex-1">
                  <span className="block break-words">{goal.name}</span>
                  <span className="block text-sm text-slate">
                    {goal.date <= today ? "Waiting for your answer on This month" : `By ${shortDay(goal.date)} · about ${money(setAsidePerWeek(goal, today))} a week`}
                  </span>
                </span>
                <span className="shrink-0">{exactMoney(goal.amount)}</span>
              </button>
              {open === goal.id && <GoalForm {...props} goal={goal} close={() => setOpen(null)} />}
            </li>
          ))}
        </ul>
      )}
      <div className={cn("mt-3", state.goals.length > 0 && "border-t border-line pt-3")}>
        <h3 className="mb-2 font-medium">Add a goal</h3>
        <GoalForm {...props} goal={null} />
      </div>
    </>
  );
}

export function GoalForm({ state, today, update, say, goal, close }: ListProps & { goal: Goal | null; close?: () => void }) {
  const start = goal ? { name: goal.name, amount: String(goal.amount), date: goal.date } : { name: "", amount: "", date: "" };
  const [form, setForm] = useState(start);
  const [tried, setTried] = useState(false);
  const amount = parseMoney(form.amount);
  const wrongDate = dateError(form.date, state, today);

  const save = (event: React.FormEvent) => {
    event.preventDefault();
    const name = form.name.trim();
    if (!name || !amount || wrongDate) return setTried(true);
    const saved = { id: goal?.id ?? newId(), name, amount, date: form.date };
    update((s, day) => saveGoal(s, saved, day));
    say(`Setting aside about ${money(setAsidePerWeek(saved, today))} a week for ${name}.`);
    if (close) return close();
    setForm(start);
    setTried(false);
  };

  return (
    <form onSubmit={save} noValidate aria-label={goal ? `Edit ${goal.name}` : "Add goal"} className={cn("grid grid-cols-2 gap-3", goal && "pb-3")}>
      <TextField label="Saving for" placeholder="Spring break" value={form.name} error={tried && !form.name.trim() ? "Add a name." : null} onChange={(name) => setForm({ ...form, name })} />
      <TextField label="Goal amount" inputMode="decimal" maxLength={14} placeholder="0" value={form.amount} error={tried && !amount ? AMOUNT_ERROR : null} onChange={(value) => setForm({ ...form, amount: value })} />
      <TextField label="By" type="date" min={addDays(today, 1)} max={planEnd(state, today)} value={form.date} error={tried ? wrongDate : null} onChange={(date) => setForm({ ...form, date })} />
      <Button primary={!!goal} type="submit" className="mt-6">
        {goal ? "Save" : "Add goal"}
      </Button>
      {goal && (
        <Button
          className="col-span-2"
          onClick={() => {
            update((s, day) => removeGoal(s, goal.id, day));
            say(`Removed ${goal.name}.`, true);
          }}
        >
          Remove
        </Button>
      )}
    </form>
  );
}
