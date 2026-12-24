"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/format";
import { removeIncome, saveIncome } from "@/lib/nudge/actions";
import { activeIncomes } from "@/lib/nudge/categories";
import { changeRepeating, paydayProblem } from "@/lib/nudge/schedule";
import { newId, type RepeatingItem } from "@/lib/nudge/state";
import { addDays } from "@/lib/runway";
import type { ListProps } from "./repeats";
import { LiveAmount, NameField, nameId, OftenField, RemoveButton, ROW, useSaved, type Often } from "./row-fields";
import { CONTROL, TextButton } from "./ui";

const MAX_DAYS = 731;
const OFTEN = { weekly: "week", biweekly: "biweekly", monthly: "month", once: "month" } as const;
const FREQUENCY: Record<Often, RepeatingItem["frequency"]> = { week: "weekly", biweekly: "biweekly", month: "monthly" };

const blank = (): RepeatingItem => ({ id: newId(), name: "", amount: 0, frequency: "biweekly", next: "" });
const isEmpty = (item: RepeatingItem) => !item.name && !item.amount && !item.next;

/** Pay that repeats, changed right where it is. A new one is saved once it has a name, an amount and its next payday. */
export function Income({ state, today, update, say }: ListProps) {
  const [added, setAdded] = useState<RepeatingItem[]>([]);
  const { saved, cancel } = useSaved(say);
  const items = activeIncomes(state).filter((i) => i.frequency !== "once");
  const isSaved = (id: string) => items.some((i) => i.id === id);
  const rows = [...items, ...added.filter((i) => !isSaved(i.id))];

  const change = (item: RepeatingItem, changes: Partial<RepeatingItem>) => {
    const next = changeRepeating(item, changes);
    const ready = next.name && next.amount > 0 && !paydayProblem(next.next, today);
    if (!isSaved(item.id) && !ready) return setAdded((list) => list.map((i) => (i.id === item.id ? next : i)));
    setAdded((list) => list.filter((i) => i.id !== item.id));
    update((s, day) => {
      const current = s.incomes.find((i) => i.id === item.id);
      return saveIncome(s, current ? changeRepeating(current, changes) : next, day);
    });
    saved();
  };
  const remove = (item: RepeatingItem) => {
    if (!isSaved(item.id)) return setAdded((list) => list.filter((i) => i.id !== item.id));
    if (!window.confirm(`Remove ${item.name}? Past pay stays.`)) return;
    cancel(); // or "Saved" would replace Undo
    update((s, day) => removeIncome(s, item.id, day));
    say(`Removed ${item.name}.`, true);
  };
  const add = () => {
    const empty = added.find(isEmpty);
    if (empty) return document.getElementById(nameId(empty.id))?.focus();
    setAdded([...added, blank()]);
  };

  return (
    <section aria-label="Income">
      <p className="text-sm text-slate">Pay that repeats. It adds itself on each payday.</p>
      {rows.length > 0 && (
        <ul className="mt-3 divide-y divide-line border-y border-line">
          {rows.map((item) => (
            <Row key={item.id} item={item} isNew={!isSaved(item.id)} today={today} change={(changes) => change(item, changes)} remove={() => remove(item)} />
          ))}
        </ul>
      )}
      <TextButton onClick={add}>+ Add income</TextButton>
    </section>
  );
}

function Row({ item, isNew, today, change, remove }: { item: RepeatingItem; isNew: boolean; today: string; change: (changes: Partial<RepeatingItem>) => void; remove: () => void }) {
  const { id, name, amount, frequency, next } = item;
  const label = name || "new income";
  const started = isNew && !isEmpty(item);
  const missing = [!name && "a name", !amount && "an amount", !next && "the next payday"].filter(Boolean);
  return (
    <li className={ROW}>
      <NameField id={id} name={name} what="income" isNew={isNew} missing={started} onChange={(text) => change({ name: text })} />
      <LiveAmount label={`Amount of ${label}`} value={amount} placeholder="Amount" required missing={started && !amount} onChange={(value) => change({ amount: value })} />
      <OftenField label={`How often for ${label}`} value={OFTEN[frequency]} onChange={(often) => change({ frequency: FREQUENCY[often] })} />
      <RemoveButton label={label} onClick={remove} />
      <Payday label={`Next payday for ${label}`} value={next} today={today} missing={started && !next} onChange={(date) => change({ next: date })} />
      {started && missing.length > 0 && <p className="col-span-full text-sm text-slate">Add {missing.join(missing.length > 2 ? ", " : " and ")} to save this.</p>}
    </li>
  );
}

function Payday({ label, value, today, missing, onChange }: { label: string; value: string; today: string; missing: boolean; onChange: (date: string) => void }) {
  const [text, setText] = useState(value);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (document.activeElement !== input.current) setText(value);
  }, [value]);
  const problem = text ? paydayProblem(text, today) : null;
  return (
    <>
      <span aria-hidden className="col-start-1 text-sm text-slate">
        Next payday
      </span>
      <input
        ref={input}
        type="date"
        aria-label={label}
        aria-invalid={problem !== null || missing}
        min={addDays(today, 1)}
        max={addDays(today, MAX_DAYS)}
        value={text}
        className={cn(CONTROL, "col-span-2 appearance-none !px-2.5", problem && "border-clay")}
        onChange={(e) => {
          setText(e.target.value);
          if (e.target.value && !paydayProblem(e.target.value, today)) onChange(e.target.value);
        }}
        onBlur={() => !text && setText(value)}
      />
      {problem && <p className="col-span-full text-sm text-clay">{problem}</p>}
    </>
  );
}
