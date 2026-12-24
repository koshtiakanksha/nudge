"use client";

import { useState } from "react";
import { deleteCategory, saveCategory, setBudget, setInvestGoal } from "@/lib/nudge/actions";
import { billsIn, hasLimits, totalLimits } from "@/lib/nudge/budgets";
import { usualMonth } from "@/lib/nudge/categories";
import { monthOf } from "@/lib/nudge/history";
import { investing, typedGoal } from "@/lib/nudge/invest";
import { exactMoney } from "@/lib/nudge/money";
import { newId, OTHER, type Category } from "@/lib/nudge/state";
import type { ListProps } from "./repeats";
import { LiveAmount, NAME, NameField, nameId, OftenField, RemoveButton, ROW, useSaved, type Often } from "./row-fields";
import { PER_TEXT, SavedAmount, TextButton, TYPES } from "./ui";

const blank = (): Category => ({ id: newId(), name: "", amount: 0, per: "month", type: "spending" });

/** Every category with its budget, changed right where it is. Everything saves as it's typed. */
export function Categories(props: ListProps) {
  const { state, update, say } = props;
  /** Rows added on this visit. They stay at the bottom, and are only saved once they have a name. */
  const [added, setAdded] = useState<Category[]>([]);
  const { saved, cancel } = useSaved(say);

  const { earned } = usualMonth(state);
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
      cancel(); // or "Saved" would replace Undo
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
      {earned > 0 && (
        <p className="mt-6">
          Income per month: <span className="tabular-nums">{exactMoney(earned)}</span>
        </p>
      )}
      <p className={earned > 0 ? "mt-1" : "mt-6"}>
        Total limits per month: <span className="tabular-nums">{exactMoney(totalLimits(state))}</span>
      </p>
    </>
  );
}

function Row({ state, category, isNew, change, remove }: ListProps & { category: Category; isNew: boolean; change: (changes: Partial<Category>) => void; remove: () => void }) {
  const { id, name, type, amount, per } = category;
  const fixed = billsIn(state, id);
  const label = name || "New category";

  return (
    <li className={ROW}>
      <NameField id={id} name={name} what="category" isNew={isNew} missing={amount > 0} onChange={(next) => change({ name: next })} />
      {type !== "investing" && (
        <>
          <LiveAmount label={`${type === "saving" ? "Set aside" : "Limit"} for ${label}`} value={amount} placeholder={type === "saving" ? "0" : "No limit"} onChange={(next) => change({ amount: next })} />
          <OftenField label={`How often for ${label}`} value={per === "once" ? "month" : per} onChange={(next) => change({ per: next })} />
        </>
      )}
      {id !== OTHER && (
        <RemoveButton label={label} onClick={remove} />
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
