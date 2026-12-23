"use client";

import { useState } from "react";
import { monthName, monthSpending, savePastMonth } from "@/lib/nudge/history";
import { OTHER } from "@/lib/nudge/state";
import { parseMoney } from "@/lib/student-plan";
import type { ScreenProps } from "./month-screen";
import { AMOUNT_ERROR, Button, Heading, TextField, TYPES } from "./ui";

/** Changes a month that was typed in as one total for each category. */
export function TypedMonthForm({ state, update, say, month, onClose }: Omit<ScreenProps, "setMonth" | "today"> & { onClose: () => void }) {
  const start = monthSpending(state, month);
  // Income and categories can share an id ("other"), so each field has its own key.
  const [text, setText] = useState<Record<string, string>>(() => {
    const texts = (kind: string, totals: Record<string, number>) => Object.entries(totals).map(([id, total]) => [`${kind}:${id}`, total > 0 ? String(total) : ""]);
    return Object.fromEntries([...texts("in", start.byIncome), ...texts("out", start.byCategory)]);
  });
  const [tried, setTried] = useState(false);
  const amount = (key: string) => (text[key]?.trim() ? parseMoney(text[key]) : 0);
  const incomes = [...state.incomes.filter((i) => (!i.removed && i.frequency !== "once") || start.byIncome[i.id]), { id: OTHER, name: "Other income" }];
  const categories = state.categories.filter((c) => (!c.removed && !c.into && c.per !== "once") || start.byCategory[c.id]);
  const keys = [...incomes.map((i) => `in:${i.id}`), ...categories.map((c) => `out:${c.id}`)];
  const empty = keys.every((key) => amount(key) === 0);
  /** What was typed. A known amount that was cleared is saved as 0. */
  const totals = (kind: string, ids: { id: string }[], before: Record<string, number>) =>
    Object.fromEntries(ids.map(({ id }) => [id, amount(`${kind}:${id}`) ?? 0] as const).filter(([id, value]) => value || before[id]));

  const save = (event: React.FormEvent) => {
    event.preventDefault();
    if (empty || keys.some((key) => amount(key) === null)) return setTried(true);
    const income = totals("in", incomes, start.byIncome);
    update((s) => savePastMonth(s, month, totals("out", categories, start.byCategory), Object.keys(income).length > 0 ? income : undefined));
    say(`Saved ${monthName(month)}.`, true);
    onClose();
  };
  const field = (key: string, label: string) => (
    <TextField key={key} label={label} inputMode="decimal" maxLength={14} placeholder="0" value={text[key] ?? ""} error={tried && amount(key) === null ? AMOUNT_ERROR : null} onChange={(value) => setText({ ...text, [key]: value })} />
  );

  return (
    <form onSubmit={save} noValidate>
      <h1 className="mt-4 font-display text-2xl">{monthName(month)} totals</h1>
      <Heading>In</Heading>
      <div className="grid grid-cols-2 gap-3">{incomes.map(({ id, name }) => field(`in:${id}`, name))}</div>
      {TYPES.map(({ type, title }) => {
        const own = categories.filter((c) => c.type === type);
        return (
          own.length > 0 && (
            <div key={type}>
              <Heading>{title}</Heading>
              <div className="grid grid-cols-2 gap-3">{own.map(({ id, name }) => field(`out:${id}`, name))}</div>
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
        <Button onClick={onClose}>Cancel</Button>
      </div>
    </form>
  );
}
