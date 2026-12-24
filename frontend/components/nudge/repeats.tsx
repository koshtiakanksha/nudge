"use client";

import { useState } from "react";
import { removeCategory, removeIncome, saveCategory, saveIncome } from "@/lib/nudge/actions";
import { activeCategories, activeIncomes, isAutomatic } from "@/lib/nudge/categories";
import { isDate, shortDay } from "@/lib/nudge/dates";
import { exactMoney } from "@/lib/nudge/money";
import { makeBill, makeRepeating } from "@/lib/nudge/schedule";
import type { Category, Frequency, NudgeState, Per, RepeatingItem } from "@/lib/nudge/state";
import { addDays } from "@/lib/runway";
import { parseMoney } from "@/lib/student-plan";
import { AMOUNT_ERROR, Button, SelectField, TextButton, TextField } from "./ui";
import type { Say, Update } from "./use-nudge";

const FREQUENCY: Record<Frequency, string> = { weekly: "Weekly", biweekly: "Every 2 weeks", monthly: "Monthly", once: "One time" };
const PER: Record<Frequency, Per> = { weekly: "week", biweekly: "biweekly", monthly: "month", once: "once" };
const FROM_PER: Record<Per, Frequency> = { week: "weekly", biweekly: "biweekly", month: "monthly", once: "once" };
const MAX_DAYS = 731;

export interface ListProps {
  state: NudgeState;
  today: string;
  update: Update;
  say: Say;
}

type Row = { income: RepeatingItem; payment?: undefined } | { payment: Category & { next: string }; income?: undefined };

/** Payments that add themselves, and anything one-time that's still to come. New ones are made on the Add screen. Repeating income has its own list. */
export function Repeats(props: ListProps) {
  const { state } = props;
  const [open, setOpen] = useState<string | null>(null);
  const rows: Row[] = [
    ...activeIncomes(state).filter((i) => i.frequency === "once").map((income) => ({ income })),
    ...(activeCategories(state).filter(isAutomatic) as (Category & { next: string })[]).map((payment) => ({ payment })),
  ];
  if (rows.length === 0) return <p className="text-sm text-slate">None yet. When you add something, choose how often it repeats.</p>;
  return (
    <ul className="divide-y divide-line">
      {rows.map((row) => {
        const item = row.income ?? row.payment;
        const often = row.income ? row.income.frequency : FROM_PER[row.payment.per];
        return (
          <li key={item.id}>
            <button type="button" aria-expanded={open === item.id} onClick={() => setOpen(open === item.id ? null : item.id)} className="flex min-h-14 w-full items-center gap-4 py-2 text-left">
              <span className="min-w-0 flex-1">
                <span className="block break-words">{item.name}</span>
                <span className="block text-sm text-slate">
                  {FREQUENCY[often]}, {often === "once" ? "" : "next "}
                  {shortDay(item.next)}
                </span>
              </span>
              <span className="shrink-0 tabular-nums">
                {row.income ? "+" : ""}
                {exactMoney(item.amount)}
              </span>
            </button>
            {open === item.id && <RepeatForm {...props} row={row} close={() => setOpen(null)} />}
          </li>
        );
      })}
    </ul>
  );
}

export function RepeatForm({ state, today, update, say, row, close }: ListProps & { row: Row; close: () => void }) {
  const item = row.income ?? row.payment;
  const before: Frequency = row.income ? row.income.frequency : FROM_PER[row.payment.per];
  const [name, setName] = useState(item.name);
  const [amountText, setAmountText] = useState(String(item.amount));
  const [often, setOften] = useState(before);
  const [next, setNext] = useState(item.next);
  const [into, setInto] = useState(row.payment?.into ?? "");
  const [tried, setTried] = useState(false);
  const amount = parseMoney(amountText);
  const wrongDate = !isDate(next) || next <= today || next > addDays(today, MAX_DAYS) ? "Pick a date after today." : null;

  const save = (event: React.FormEvent) => {
    event.preventDefault();
    if (!name.trim() || !amount || wrongDate) return setTried(true);
    // An unchanged date keeps its day, so the 31st stays the 31st after February.
    const day = item.dayOfMonth && item.next === next && before === often ? { dayOfMonth: item.dayOfMonth } : {};
    if (row.income) {
      update((s, now) => saveIncome(s, { ...makeRepeating(item.id, name.trim(), amount, often, next), ...day }, now));
    } else {
      const type = state.categories.find((c) => c.id === into)?.type ?? row.payment.type;
      update((s, now) => saveCategory(s, { ...makeBill(item.id, name.trim(), amount, PER[often], next, type), ...day, ...(into ? { into } : {}) }, now));
    }
    say(`Saved ${name.trim()}.`, true);
    close();
  };

  return (
    <form onSubmit={save} noValidate aria-label={`Edit ${item.name}`} className="settle grid grid-cols-2 gap-3 pb-5">
      <TextField label="Name" value={name} error={tried && !name.trim() ? "Add a name." : null} onChange={setName} />
      <TextField label="Amount" inputMode="decimal" maxLength={14} value={amountText} error={tried && !amount ? AMOUNT_ERROR : null} onChange={setAmountText} />
      <SelectField label="Repeat" value={often} options={Object.fromEntries(Object.entries(FREQUENCY).filter(([key]) => (key === "once") === (before === "once"))) as Record<Frequency, string>} onChange={setOften} />
      <TextField label={often === "once" ? "Date" : "Next date"} type="date" min={addDays(today, 1)} max={addDays(today, MAX_DAYS)} value={next} error={tried ? wrongDate : null} onChange={setNext} />
      {row.payment?.into && (
        <div className="col-span-2">
          <SelectField label="Category" value={into} options={Object.fromEntries(state.categories.filter((c) => c.id === row.payment.into || (!c.removed && !c.next)).map((c) => [c.id, c.name]))} onChange={setInto} />
        </div>
      )}
      <div className="col-span-2 flex items-center gap-3">
        <Button primary type="submit">
          Save
        </Button>
        <Button onClick={close}>Cancel</Button>
        <TextButton
          className="ml-auto !text-clay"
          onClick={() => {
            update((s, day) => (row.income ? removeIncome(s, item.id, day) : removeCategory(s, item.id, day)));
            say(`Stopped ${item.name}. Past entries stay.`, true);
          }}
        >
          Stop it
        </TextButton>
      </div>
    </form>
  );
}
