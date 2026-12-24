"use client";

import { useState } from "react";
import { newInvestments } from "@/lib/nudge/entry";
import { deletePastMonth, monthName, monthOf, monthSpending, pastMonths, savePastMonth } from "@/lib/nudge/history";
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

interface Props extends ListProps {
  month: string;
  setMonth: (month: string) => void;
  /** Whether something was typed and not saved yet. */
  onDirty: (dirty: boolean) => void;
}

/** A whole past month, as one total for each category. Starts from what's already known about it. */
export function TypedMonthForm({ state, today, update, say, month, setMonth, onDirty }: Props) {
  const editing = state.history.some((past) => past.month === month);
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [tried, setTried] = useState(false);
  const [investments] = useState<Category>(newInvestments);
  const change = (next: Record<string, string>) => {
    setTyped(next);
    onDirty(Object.keys(next).length > 0);
  };

  const start = monthSpending(state, month);
  const text = { ...known(state, month), ...typed };
  const amount = (key: string) => (text[key]?.trim() ? parseMoney(text[key]) : 0);
  const incomes = [...state.incomes.filter((i) => (!i.removed && i.frequency !== "once") || start.byIncome[i.id]), { id: OTHER, name: "Other income" }];
  const own = state.categories.filter((c) => (!c.removed && !c.into && c.per !== "once") || start.byCategory[c.id]);
  const categories = own.some((c) => c.type === "investing") ? own : [...own, investments];
  const keys = [...incomes.map((i) => `in:${i.id}`), ...categories.map((c) => `out:${c.id}`)];
  const empty = keys.every((key) => amount(key) === 0);
  const months = pastMonths(today);
  const logged = !editing && state.log.some((l) => monthOf(l.date) === month);
  /** What was typed. A known amount that was cleared is saved as 0. */
  const totals = (kind: string, ids: { id: string }[], before: Record<string, number>) =>
    Object.fromEntries(ids.map(({ id }) => [id, amount(`${kind}:${id}`) ?? 0] as const).filter(([id, value]) => value || before[id]));

  const done = (message: string) => {
    say(message, true);
    change({});
    setTried(false);
  };
  const remove = () => {
    update((s) => deletePastMonth(s, month));
    done(`Deleted the totals for ${monthName(month)}.`);
  };

  const save = (event: React.FormEvent) => {
    event.preventDefault();
    if (empty && editing) return remove(); // everything was cleared
    if (empty || keys.some((key) => amount(key) === null)) return setTried(true);
    const income = totals("in", incomes, start.byIncome);
    const out = totals("out", categories, start.byCategory);
    update((s) => {
      const ready = out[investments.id] ? { ...s, categories: [investments, ...s.categories] } : s;
      return savePastMonth(ready, month, out, Object.keys(income).length > 0 ? income : undefined);
    });
    done(`Saved ${monthName(month)}.`);
  };
  const field = (key: string, label: string) => (
    <TextField key={key} label={label} inputMode="decimal" maxLength={14} placeholder="0" value={text[key] ?? ""} error={tried && amount(key) === null ? AMOUNT_ERROR : null} onChange={(value) => change({ ...typed, [key]: value })} />
  );

  return (
    <form onSubmit={save} noValidate aria-label={editing ? "Edit a past month" : "Add a past month"}>
      <SelectField label="Month" value={month} options={Object.fromEntries((months.includes(month) ? months : [...months, month]).map((m) => [m, monthName(m)]))} onChange={setMonth} />
      <p className="mt-3 text-sm text-slate">
        {logged ? "This starts from the entries you have. The totals you save count instead of them. " : "One total for each. Leave out what you don't know. "}
        Your balance stays the same.
      </p>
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
        {editing && (
          <Button className="ml-auto !border-clay/50 !text-clay" onClick={remove}>
            Delete totals
          </Button>
        )}
      </div>
    </form>
  );
}
