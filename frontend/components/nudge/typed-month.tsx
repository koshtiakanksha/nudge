"use client";

import { useState } from "react";
import { deletePastMonth, savePastMonth } from "@/lib/nudge/actions";
import { newInvestments } from "@/lib/nudge/entry";
import { beforeSetup, monthName, monthOf, monthSpending, pastMonths } from "@/lib/nudge/history";
import { exactMoney } from "@/lib/nudge/money";
import { shortMonth } from "@/lib/nudge/month-view";
import { OTHER, type Category, type PastMonth } from "@/lib/nudge/state";
import { parseMoney } from "@/lib/student-plan";
import type { ListProps } from "./repeats";
import { AMOUNT_ERROR, Button, Heading, Segments, SelectField, TextField, TYPES } from "./ui";

/** Income and categories can share an id ("other"), so each field has its own key. */
function known(past: PastMonth | undefined): Record<string, string> {
  const texts = (kind: string, totals: Record<string, number>) => Object.entries(totals).map(([id, total]) => [`${kind}:${id}`, total > 0 ? String(total) : ""]);
  return Object.fromEntries([...texts("in", past?.income ?? {}), ...texts("out", past?.totals ?? {})]);
}

interface Props extends ListProps {
  month: string;
  setMonth: (month: string) => void;
  /** Whether something was typed and not saved yet. */
  onDirty: (dirty: boolean) => void;
  close: () => void;
}

/** Whether the bank balance has these totals in it already. */
const IN_BANK: { id: "yes" | "no"; name: string }[] = [
  { id: "yes", name: "Yes" },
  { id: "no", name: "No" },
];

/** A whole month, as one total for each category. They add to the entries it has. */
export function TypedMonthForm({ state, today, update, say, month, setMonth, onDirty, close }: Props) {
  const past = state.history.find((p) => p.month === month);
  const editing = past !== undefined;
  const setup = beforeSetup(state, month);
  // Totals typed before they could change the balance stay out of it, unless the answer changes.
  const ask = setup === "partly" || (setup === "no" && editing && !past.inBank);
  const [answer, setAnswer] = useState<"yes" | "no" | null>(null);
  const already = setup === "yes" || (ask && (answer ?? (past?.inBank ? "no" : "yes")) === "yes");
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [tried, setTried] = useState(false);
  const [investments] = useState<Category>(newInvestments);
  const change = (next: Record<string, string>) => {
    setTyped(next);
    onDirty(Object.keys(next).length > 0);
  };

  const text = { ...known(past), ...typed };
  const amount = (key: string) => (text[key]?.trim() ? parseMoney(text[key]) : 0);
  const incomes = [...state.incomes.filter((i) => (!i.removed && i.frequency !== "once") || past?.income?.[i.id]), { id: OTHER, name: "Other income" }];
  const own = state.categories.filter((c) => (!c.removed && !c.into && c.per !== "once") || past?.totals[c.id]);
  const categories = own.some((c) => c.type === "investing") ? own : [...own, investments];
  const keys = [...incomes.map((i) => `in:${i.id}`), ...categories.map((c) => `out:${c.id}`)];
  const empty = keys.every((key) => amount(key) === 0);
  const months = [monthOf(today), ...pastMonths(today)];
  const entries = state.log.filter((l) => monthOf(l.date) === month && !l.inTotal);
  const logged = monthSpending({ ...state, history: [], log: entries }, month);
  const totals = (kind: string, ids: { id: string }[]) => Object.fromEntries(ids.map(({ id }) => [id, amount(`${kind}:${id}`) ?? 0] as const).filter(([, value]) => value > 0));

  const done = (message: string) => {
    say(message, true);
    onDirty(false);
    close();
  };
  const remove = () => {
    update((s, day) => deletePastMonth(s, month, day));
    done(`Deleted the totals for ${monthName(month)}.`);
  };

  const save = (event: React.FormEvent) => {
    event.preventDefault();
    if (empty && editing) return remove(); // everything was cleared
    if (empty || keys.some((key) => amount(key) === null)) return setTried(true);
    const income = totals("in", incomes);
    const out = totals("out", categories);
    update((s, day) => {
      const ready = out[investments.id] ? { ...s, categories: [investments, ...s.categories] } : s;
      return savePastMonth(ready, { month, totals: out, ...(Object.keys(income).length > 0 ? { income } : {}), inBank: !already }, day);
    });
    done(`Saved ${monthName(month)}.`);
  };
  const field = (key: string, label: string) => (
    <TextField key={key} label={label} inputMode="decimal" maxLength={14} placeholder="0" value={text[key] ?? ""} error={tried && amount(key) === null ? AMOUNT_ERROR : null} onChange={(value) => change({ ...typed, [key]: value })} />
  );

  return (
    <form onSubmit={save} noValidate aria-label={editing ? "Edit whole month" : "Add whole month"}>
      <SelectField label="Month" value={month} options={Object.fromEntries((months.includes(month) ? months : [...months, month]).map((m) => [m, monthName(m)]))} onChange={setMonth} />
      <p className="mt-3 text-sm text-slate">
        One total for each. Leave out what you don&apos;t know.
        {entries.length > 0 &&
          ` These are added to the ${entries.length === 1 ? "entry" : `${entries.length} entries`} you have in ${shortMonth(month)}: In ${exactMoney(logged.earned ?? 0)} · Out ${exactMoney(logged.spent)} · Invested ${exactMoney(logged.invested)}.`}
        {!ask && (already ? " It's from before you started, so your bank balance stays the same." : " Your bank balance changes with them.")}
      </p>
      {ask && (
        <div className="mt-6">
          <p className="mb-2">Does your bank balance already include these?</p>
          <Segments label="Does your bank balance already include these?" options={IN_BANK} value={already ? "yes" : "no"} onChange={setAnswer} />
          <p className="mt-2 text-sm text-slate">{already ? "Your bank balance stays the same." : "Your bank balance changes with them."}</p>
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
        <Button onClick={close}>Cancel</Button>
        {editing && (
          <Button className="ml-auto !border-clay/50 !text-clay" onClick={remove}>
            Delete totals
          </Button>
        )}
      </div>
    </form>
  );
}
