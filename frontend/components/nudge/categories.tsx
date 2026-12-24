"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/format";
import { deleteCategory, saveCategory, setBudget, setInvestGoal } from "@/lib/nudge/actions";
import { billsIn, hasLimits, totalLimits } from "@/lib/nudge/budgets";
import { monthOf } from "@/lib/nudge/history";
import { investing, typedGoal } from "@/lib/nudge/invest";
import { exactMoney } from "@/lib/nudge/money";
import { newId, OTHER, type Category } from "@/lib/nudge/state";
import { parseMoney } from "@/lib/student-plan";
import type { ListProps } from "./repeats";
import { CONTROL, PER_TEXT, SavedAmount, TextButton, TYPES } from "./ui";

type Often = "week" | "biweekly" | "month";
const OFTEN: [Often, string][] = [
  ["week", "Weekly"],
  ["biweekly", "Every 2 weeks"],
  ["month", "Monthly"],
];
const SAID_MS = 500; // after the last key, so it's said once and not for every letter

const blank = (): Category => ({ id: newId(), name: "", amount: 0, per: "month", type: "spending" });
const nameId = (id: string) => `name-${id}`;

/** Every category with its budget, changed right where it is. Everything saves as it's typed. */
export function Categories(props: ListProps) {
  const { state, update, say } = props;
  /** Rows added on this visit. They stay at the bottom, and are only saved once they have a name. */
  const [added, setAdded] = useState<Category[]>([]);
  const timer = useRef<number>();
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const saved = () => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => say("Saved", false, true), SAID_MS);
  };

  const items = state.categories.filter((c) => !c.removed && !c.next);
  const isSaved = (id: string) => items.some((c) => c.id === id);
  const isNew = (id: string) => added.some((c) => c.id === id);

  const change = (category: Category, changes: Partial<Category>) => {
    const next = { ...category, ...changes };
    if (isNew(category.id)) setAdded((rows) => rows.map((c) => (c.id === category.id ? next : c)));
    if (!next.name) {
      // A new row whose name was cleared again goes back to not being saved.
      if (isSaved(category.id)) update((s, day) => deleteCategory(s, category.id, day));
      return;
    }
    update((s, day) => saveCategory(s, { ...(s.categories.find((c) => c.id === category.id) ?? next), ...changes }, day));
    saved();
  };
  const remove = (category: Category) => {
    if (isSaved(category.id)) {
      const after = { spending: "Past entries move to Other.", investing: "Past entries still count as invested.", saving: "Past entries still count as savings." }[category.type];
      if (!window.confirm(`Remove ${category.name}? ${after}`)) return;
      window.clearTimeout(timer.current); // or "Saved" would replace Undo
      update((s, day) => deleteCategory(s, category.id, day));
      say(`Removed ${category.name}.`, true);
    }
    setAdded((rows) => rows.filter((c) => c.id !== category.id));
  };
  const add = () => {
    const empty = added.find((c) => !c.name);
    if (empty) return document.getElementById(nameId(empty.id))?.focus();
    setAdded([...added, blank()]);
  };

  return (
    <>
      {TYPES.map(({ type, title }) => {
        const own = items.filter((c) => c.type === type && !isNew(c.id));
        const rows = type === "spending" ? [...own, ...added.map((row) => items.find((c) => c.id === row.id) ?? row)] : own;
        if (rows.length === 0 && type !== "investing") return null;
        return (
          <section key={type} aria-label={title} className="mt-6">
            <h3 className="mb-1 text-sm font-medium text-slate">{title}</h3>
            <ul className="divide-y divide-line border-y border-line">
              {type === "investing" && <InvestGoalRow {...props} saved={saved} />}
              {rows.map((category) => (
                <Row key={category.id} {...props} category={category} isNew={isNew(category.id)} change={(changes) => change(category, changes)} remove={() => remove(category)} />
              ))}
            </ul>
            {type === "spending" && <TextButton onClick={add}>+ Add category</TextButton>}
          </section>
        );
      })}
      {!hasLimits(state) && state.budget ? (
        <div className="mt-6">
          <SavedAmount label="One limit for the whole month" value={state.budget} placeholder="No limit" zeroClears onSave={(budget) => update((s, day) => setBudget(s, budget, day))} onClear={() => update((s, day) => setBudget(s, null, day))} />
        </div>
      ) : null}
      <p className="mt-6">
        Total limits per month: <span className="tabular-nums">{exactMoney(totalLimits(state))}</span>
      </p>
    </>
  );
}

// One line on most phones. On the narrowest, the amount and how often go under the name.
const ROW = "grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_1.75rem] items-center gap-x-2 gap-y-1 py-2 min-[370px]:grid-cols-[minmax(0,1fr)_5.5rem_6.5rem_1.75rem]";
const NAME = "col-span-2 min-[370px]:col-span-1";

function Row({ state, category, isNew, change, remove }: ListProps & { category: Category; isNew: boolean; change: (changes: Partial<Category>) => void; remove: () => void }) {
  const { id, name, type, amount, per } = category;
  const [text, setText] = useState(name);
  const input = useRef<HTMLInputElement>(null);
  const before = useRef(name);
  useEffect(() => {
    if (document.activeElement !== input.current) setText(name); // changed somewhere else, such as by Undo
  }, [name]);
  const fixed = billsIn(state, id);
  const label = name || "New category";
  const nameless = !text.trim() && amount > 0;

  return (
    <li className={ROW}>
      <input
        ref={input}
        id={nameId(id)}
        aria-label={name ? `Name of ${name}` : "New category name"}
        aria-invalid={nameless}
        autoFocus={isNew && !name}
        autoComplete="off"
        enterKeyHint="done"
        maxLength={40}
        placeholder="Name"
        value={text}
        className={cn(NAME, "h-11 min-w-0 text-ellipsis rounded-md border border-transparent bg-transparent text-base placeholder:text-slate/60 focus:border-line focus:bg-card focus:px-2", nameless && "border-clay px-2")}
        onFocus={() => (before.current = name)}
        onChange={(e) => {
          setText(e.target.value);
          if (e.target.value.trim()) change({ name: e.target.value.trim() });
        }}
        onBlur={() => {
          if (text.trim()) return setText(text.trim());
          if (isNew) return name ? change({ name: "" }) : undefined;
          // A category can't be left without a name, so it gets the one it had.
          setText(before.current);
          if (name !== before.current) change({ name: before.current });
        }}
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      />
      {type !== "investing" && (
        <>
          <LiveAmount label={`${type === "saving" ? "Set aside" : "Limit"} for ${label}`} value={amount} placeholder={type === "saving" ? "0" : "No limit"} onChange={(next) => change({ amount: next })} />
          <OftenField label={`How often for ${label}`} value={per === "once" ? "month" : per} onChange={(next) => change({ per: next })} />
        </>
      )}
      {id !== OTHER && (
        <button type="button" aria-label={`Remove ${label}`} onClick={remove} className="col-start-3 row-start-1 -mr-2 flex h-11 items-center justify-center text-xl leading-none text-slate hover:text-clay min-[370px]:col-start-4">
          ×
        </button>
      )}
      {fixed.length > 0 && <p className="col-span-full text-sm text-slate">Not counting {fixed.map((b) => `${b.name}, ${exactMoney(b.amount)} a ${PER_TEXT[b.per]}`).join(", and ")}, which adds itself.</p>}
    </li>
  );
}

function InvestGoalRow({ state, today, update, say, saved }: ListProps & { saved: () => void }) {
  const { waiting } = investing(state, monthOf(today));
  const goal = typedGoal(state, monthOf(today));
  const save = (amount: number, per: Often) => {
    update((s, day) => setInvestGoal(s, amount, day, false, per));
    saved();
  };
  return (
    <li className={ROW}>
      <p className={NAME}>Invest goal</p>
      <LiveAmount label="Invest goal" value={goal.amount} placeholder="No goal" onChange={(amount) => save(amount, goal.per)} />
      <OftenField label="How often for the invest goal" value={goal.per} onChange={(per) => save(goal.amount, per)} />
      {waiting > 0 && (
        <TextButton
          className="col-span-full justify-self-start text-left"
          onClick={() => {
            update((s, day) => setInvestGoal(s, goal.amount, day, true, goal.per));
            say(`Let go of ${exactMoney(waiting)}.`, true);
          }}
        >
          Let go of the {exactMoney(waiting)} waiting to invest
        </TextButton>
      )}
    </li>
  );
}

/** An amount that saves with every key. Empty is 0. Something that isn't an amount is left alone, and marked once you leave the field. */
function LiveAmount({ label, value, placeholder, onChange }: { label: string; value: number; placeholder: string; onChange: (amount: number) => void }) {
  const show = (amount: number) => (amount > 0 ? String(amount) : "");
  const read = (typed: string) => (typed.trim() ? parseMoney(typed) : 0);
  const [text, setText] = useState(show(value));
  const [left, setLeft] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (document.activeElement !== input.current) setText(show(value));
  }, [value]);
  const wrong = read(text) === null;
  return (
    <input
      ref={input}
      aria-label={label}
      aria-invalid={wrong}
      inputMode="decimal"
      autoComplete="off"
      maxLength={14}
      placeholder={placeholder}
      value={text}
      className={cn(CONTROL, "col-start-1 !px-2.5 min-[370px]:col-start-auto", wrong && left && "border-clay")}
      onFocus={() => setLeft(false)}
      onChange={(e) => {
        setText(e.target.value);
        const amount = read(e.target.value);
        if (amount !== null && amount !== value) onChange(amount);
      }}
      onBlur={() => {
        setLeft(true);
        const amount = read(text);
        if (amount !== null) setText(show(amount));
      }}
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
    />
  );
}

/** The real list is on top but clear, so the words can be small without iPhones zooming in. */
function OftenField({ label, value, onChange }: { label: string; value: Often; onChange: (value: Often) => void }) {
  return (
    <span className="relative flex h-11 items-center justify-between gap-1 rounded-md px-1 text-sm focus-within:outline focus-within:outline-2 focus-within:outline-moss">
      <span aria-hidden className="whitespace-nowrap">
        {OFTEN.find(([id]) => id === value)![1]}
      </span>
      <span aria-hidden className="mb-1 h-1.5 w-1.5 shrink-0 rotate-45 border-b border-r border-slate" />
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value as Often)} className="absolute inset-0 h-full w-full cursor-pointer text-base opacity-0">
        {OFTEN.map(([id, name]) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
    </span>
  );
}
