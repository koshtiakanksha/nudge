"use client";

import { useState } from "react";
import { newInvestments } from "@/lib/nudge/entry";
import { monthName, monthOf, monthsToAdd, monthSpending, savePastMonth } from "@/lib/nudge/history";
import { OTHER, type Category, type NudgeState } from "@/lib/nudge/state";
import { parseMoney } from "@/lib/student-plan";
import type { ListProps } from "./repeats";
import { AMOUNT_ERROR, Button, Heading, SelectField, TextField, TYPES } from "./ui";

/** Income and categories can share an id ("other"), so each field has its own key. */
function known(state: NudgeState, month: string): Record<string, string> {
  const { byCategory, byIncome } = monthSpending(state, month);
  const texts = (kind: string, totals: Record<string, number>) => Object.entries(totals).map(([id, total]) => [`${kind}:${id}`, total > 0 ? String(total) : ""]);
  return Object.fromEntries([...texts("in", byIncome), ...texts("out", byCategory)]);
}

/** A whole past month, as one total for each category. Starts from what's already known about it. */
export function TypedMonthForm({ state, today, update, say, first, onClose }: ListProps & { first: string; onClose: (saved: string | null) => void }) {
  const editing = state.history.some((past) => past.month === first);
  const [month, setMonth] = useState(first);
  /** Only what was typed here, so picking another month keeps it. */
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [tried, setTried] = useState(false);
  const [investments] = useState<Category>(newInvestments);

  const start = monthSpending(state, month);
  const text = { ...known(state, month), ...typed };
  const amount = (key: string) => (text[key]?.trim() ? parseMoney(text[key]) : 0);
  const incomes = [...state.incomes.filter((i) => (!i.removed && i.frequency !== "once") || start.byIncome[i.id]), { id: OTHER, name: "Other income" }];
  const own = state.categories.filter((c) => (!c.removed && !c.into && c.per !== "once") || start.byCategory[c.id]);
  const categories = own.some((c) => c.type === "investing") ? own : [...own, investments];
  const keys = [...incomes.map((i) => `in:${i.id}`), ...categories.map((c) => `out:${c.id}`)];
  const empty = keys.every((key) => amount(key) === 0);
  const months = monthsToAdd(state, today);
  const logged = !editing && state.log.some((l) => monthOf(l.date) === month);
  /** What was typed. A known amount that was cleared is saved as 0. */
  const totals = (kind: string, ids: { id: string }[], before: Record<string, number>) =>
    Object.fromEntries(ids.map(({ id }) => [id, amount(`${kind}:${id}`) ?? 0] as const).filter(([id, value]) => value || before[id]));

  const save = (event: React.FormEvent) => {
    event.preventDefault();
    if (empty || keys.some((key) => amount(key) === null)) return setTried(true);
    const income = totals("in", incomes, start.byIncome);
    const out = totals("out", categories, start.byCategory);
    update((s) => {
      const ready = out[investments.id] ? { ...s, categories: [investments, ...s.categories] } : s;
      return savePastMonth(ready, month, out, Object.keys(income).length > 0 ? income : undefined);
    });
    say(`Saved ${monthName(month)}.`, true);
    onClose(month);
  };
  const field = (key: string, label: string) => (
    <TextField key={key} label={label} inputMode="decimal" maxLength={14} placeholder="0" value={text[key] ?? ""} error={tried && amount(key) === null ? AMOUNT_ERROR : null} onChange={(value) => setTyped({ ...typed, [key]: value })} />
  );

  return (
    <form onSubmit={save} noValidate aria-label={editing ? "Edit a past month" : "Add a past month"}>
      <h1 className="mt-4 font-display text-2xl">{editing ? `${monthName(month)} totals` : "Add a past month"}</h1>
      <p className="mt-2 text-sm text-slate">One total for each. Leave out what you don&apos;t know. Your balance stays the same.</p>
      {!editing && (
        <div className="mt-6">
          <SelectField label="Month" value={month} options={Object.fromEntries((months.includes(first) ? months : [...months, first]).map((m) => [m, monthName(m)]))} onChange={setMonth} />
          {logged && <p className="mt-2 text-sm text-slate">This month already has entries, so it starts from them. The totals you save count instead.</p>}
        </div>
      )}
      <Heading>In</Heading>
      <div className="grid grid-cols-2 gap-3">{incomes.map(({ id, name }) => field(`in:${id}`, name))}</div>
      {TYPES.map(({ type, title }) => {
        const fields = categories.filter((c) => c.type === type);
        return (
          fields.length > 0 && (
            <div key={type}>
              <Heading>{type === "investing" ? "Invested" : title}</Heading>
              <div className="grid grid-cols-2 gap-3">{fields.map(({ id, name }) => field(`out:${id}`, name))}</div>
            </div>
          )
        );
      })}
      {tried && empty && (
        <p role="alert" className="mt-3 text-sm text-clay">
          Add at least one amount.
        </p>
      )}
      <div className="mt-6 flex gap-3">
        <Button primary type="submit">
          Save
        </Button>
        <Button onClick={() => onClose(null)}>Cancel</Button>
      </div>
    </form>
  );
}
