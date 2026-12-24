"use client";

import { useState } from "react";
import { removeCategory, saveCategory, setBudget, setInvestGoal } from "@/lib/nudge/actions";
import { billsIn, hasLimits } from "@/lib/nudge/budgets";
import { usualMonth } from "@/lib/nudge/categories";
import { monthOf } from "@/lib/nudge/history";
import { investing } from "@/lib/nudge/invest";
import { exactMoney } from "@/lib/nudge/money";
import { newId, OTHER, type Category, type Per } from "@/lib/nudge/state";
import { parseMoney } from "@/lib/student-plan";
import type { ListProps } from "./repeats";
import { AMOUNT_ERROR, Button, PER_TEXT, SavedAmount, SelectField, TextButton, TextField, TYPES } from "./ui";

const NEW = "new";
/** What the amount next to a category means. Investments share one goal instead. */
const AMOUNT: Record<Category["type"], { label: string; none: string }> = {
  spending: { label: "Limit", none: "No limit" },
  saving: { label: "Set aside", none: "0" },
  investing: { label: "", none: "" },
};

/** Every category with its budget. The amount can be typed right here, and tapping a name opens the rest. */
export function Categories(props: ListProps & { first?: boolean }) {
  const { state, update, say, first = false } = props;
  const [open, setOpen] = useState<string | null>(null);
  const items = state.categories.filter((c) => !c.removed && !c.next);
  const form = (category: Category | null) => <CategoryForm category={category} update={update} say={say} close={() => setOpen(null)} />;
  return (
    <>
      <p className="mb-5 text-sm text-slate">Type a spending limit, or leave it empty. Tap a name to rename it, remove it, or make its limit weekly.</p>
      {TYPES.map(({ type, title }) => {
        const own = items.filter((c) => c.type === type);
        if (own.length === 0 && type !== "investing") return null;
        return (
          <section key={type} aria-label={title} className="mb-6">
            <h3 className="mb-1 text-sm font-medium text-slate">{title}</h3>
            <ul className="divide-y divide-line border-y border-line">
              {type === "investing" && <InvestGoalRow {...props} />}
              {own.map((category) => (
                <li key={category.id}>
                  {open === category.id ? form(category) : <Row {...props} category={category} onOpen={() => setOpen(category.id)} />}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      {open === NEW ? form(null) : <Button onClick={() => setOpen(NEW)}>New category</Button>}
      {!first && <Total {...props} />}
    </>
  );
}

const ROW = "grid min-h-16 grid-cols-[1fr_8rem] items-center gap-4 py-2";

function Row({ state, update, category, onOpen }: ListProps & { category: Category; onOpen: () => void }) {
  const { name, type, amount, per } = category;
  const fixed = billsIn(state, category.id);
  const save = (next: number) => update((s, day) => saveCategory(s, { ...category, amount: next }, day));
  return (
    <div className={ROW}>
      <button type="button" aria-label={`Edit ${name}`} onClick={onOpen} className="min-h-11 min-w-0 text-left">
        <span className="block break-words">{name}</span>
        <span className="block text-sm text-slate">
          {type !== "investing" && `a ${PER_TEXT[per]} · `}
          <span className="font-medium text-moss">Edit</span>
        </span>
      </button>
      {type !== "investing" && <SavedAmount label={`${AMOUNT[type].label} for ${name}`} hideLabel value={amount || null} placeholder={AMOUNT[type].none} zeroClears onSave={save} onClear={() => save(0)} />}
      {fixed.length > 0 && <p className="col-span-2 text-sm text-slate">Not counting {fixed.map((b) => `${b.name}, ${exactMoney(b.amount)} a ${PER_TEXT[b.per]}`).join(", and ")}, which adds itself.</p>}
    </div>
  );
}

function InvestGoalRow({ state, today, update, say }: ListProps) {
  const { goal, waiting } = investing(state, monthOf(today));
  const save = (amount: number) => update((s, day) => setInvestGoal(s, amount, day));
  return (
    <li className={ROW}>
      <p>
        Invest goal <span className="block text-sm text-slate">a month</span>
      </p>
      <SavedAmount label="Monthly invest goal" hideLabel value={goal || null} placeholder="No goal" zeroClears onSave={save} onClear={() => save(0)} />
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
    </li>
  );
}

function Total({ state, update }: ListProps) {
  return (
    <div className="mt-6 border-t border-line pt-4">
      {hasLimits(state) ? (
        <>
          <p className="flex justify-between gap-4">
            Monthly total <span className="font-display text-xl">{exactMoney(usualMonth(state).spent)}</span>
          </p>
          <p className="mt-1 text-sm text-slate">Limits and repeating payments together. A weekly one counts for about 4.3 weeks.</p>
        </>
      ) : (
        <SavedAmount label="Or one limit for the whole month" value={state.budget ?? null} placeholder="No limit" zeroClears onSave={(budget) => update((s, day) => setBudget(s, budget, day))} onClear={() => update((s, day) => setBudget(s, null, day))} />
      )}
    </div>
  );
}

export function CategoryForm({ category, update, say, close }: Pick<ListProps, "update" | "say"> & { category: Category | null; close: () => void }) {
  const [name, setName] = useState(category?.name ?? "");
  const [type, setType] = useState<Category["type"]>(category?.type ?? "spending");
  const [typed, setTyped] = useState(category?.amount ? String(category.amount) : "");
  const [per, setPer] = useState<Per>(category?.per ?? "month");
  const [tried, setTried] = useState(false);
  const amount = type === "investing" ? (category?.type === type ? category.amount : 0) : typed.trim() ? parseMoney(typed) : 0;
  const isOther = category?.id === OTHER;

  const save = (event: React.FormEvent) => {
    event.preventDefault();
    if (!name.trim() || amount === null) return setTried(true);
    const saved: Category = { ...(category ?? { id: newId() }), name: name.trim(), amount, type, per };
    update((s, day) => saveCategory(s, saved, day));
    say(`Saved ${saved.name}.`, true);
    close();
  };

  return (
    <form onSubmit={save} noValidate aria-label={category ? `Edit ${category.name}` : "New category"} className="settle grid grid-cols-2 gap-3 py-4">
      <TextField label="Name" placeholder="Subscriptions" value={name} error={tried && !name.trim() ? "Add a name." : null} onChange={setName} />
      {isOther ? <span /> : <SelectField label="Kind" value={type} options={Object.fromEntries(TYPES.map((t) => [t.type, t.title])) as Record<Category["type"], string>} onChange={setType} />}
      {type !== "investing" && (
        <>
          <TextField label={AMOUNT[type].label} inputMode="decimal" maxLength={14} placeholder={AMOUNT[type].none} value={typed} error={tried && amount === null ? AMOUNT_ERROR : null} onChange={setTyped} />
          <SelectField label="For" value={per} options={{ month: "a month", week: "a week", ...(per === "month" || per === "week" ? {} : { [per]: `a ${PER_TEXT[per]}` }) } as Record<Per, string>} onChange={setPer} />
        </>
      )}
      <div className="col-span-2 flex items-center gap-3">
        <Button primary type="submit">
          Save
        </Button>
        <Button onClick={close}>Cancel</Button>
        {category && !isOther && (
          <TextButton
            className="ml-auto !text-clay"
            onClick={() => {
              update((s, day) => removeCategory(s, category.id, day));
              say(`Removed ${category.name}. Past entries stay.`, true);
              close();
            }}
          >
            Remove
          </TextButton>
        )}
      </div>
    </form>
  );
}
