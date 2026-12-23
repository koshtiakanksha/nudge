"use client";

import { useState } from "react";
import { cn } from "@/lib/format";
import { saveCategory } from "@/lib/nudge/actions";
import { activeIncomes } from "@/lib/nudge/categories";
import { shortDay } from "@/lib/nudge/dates";
import { addEntry, choices, dateProblem, FIRST_DAY, suggest, type Entry, type Repeat, type Segment } from "@/lib/nudge/entry";
import { monthOf } from "@/lib/nudge/history";
import { exactMoney } from "@/lib/nudge/money";
import { newId, type Category, type NudgeState } from "@/lib/nudge/state";
import { addDays } from "@/lib/runway";
import { parseMoney } from "@/lib/student-plan";
import { AMOUNT_ERROR, Button, Chips, TextButton, TextField } from "./ui";
import type { Say, Update } from "./use-nudge";

const SEGMENTS: { id: Segment; name: string }[] = [
  { id: "spent", name: "Spent" },
  { id: "in", name: "In" },
  { id: "invest", name: "Invest" },
];
const REPEATS: { id: Repeat; name: string }[] = [
  { id: "never", name: "Never" },
  { id: "weekly", name: "Weekly" },
  { id: "biweekly", name: "Every 2 weeks" },
  { id: "monthly", name: "Monthly" },
];
const NAME: Record<Segment, { label: string; example: string }> = {
  spent: { label: "Store", example: "Trader Joe's" },
  in: { label: "From", example: "Campus job" },
  invest: { label: "What", example: "Index fund" },
};
const REFUND = "refund";
const NEW = "new";

export interface Draft {
  segment?: Segment;
  amount?: number;
  date?: string;
}

interface Props {
  state: NudgeState;
  today: string;
  update: Update;
  say: Say;
  /** What to start with, such as money that's waiting to be invested, or a day in an older month. */
  draft: Draft | null;
  onSaved: (month: string) => void;
}

export function AddScreen({ state, today, update, say, draft, onSaved }: Props) {
  const [segment, setSegment] = useState<Segment>(draft?.segment ?? "spent");
  const [amountText, setAmountText] = useState(draft?.amount ? String(draft.amount) : "");
  const [name, setName] = useState("");
  /** The tapped category or income. Until one is tapped, the store's usual one is used. */
  const [picked, setPicked] = useState<string | null>(null);
  const [refund, setRefund] = useState(false);
  const [adding, setAdding] = useState(false);
  const [date, setDate] = useState(draft?.date ?? today);
  const [repeat, setRepeat] = useState<Repeat>("never");
  const [tried, setTried] = useState(false);

  const amount = parseMoney(amountText);
  const wrongDate = dateProblem(date, repeat, today);
  const from = segment === "in" && !refund;
  const options = choices(state, refund ? "spent" : segment);
  const only = segment === "invest" && options.filter((c) => c.type === "investing").length === 1 ? options.find((c) => c.type === "investing")!.id : null;
  const category = picked ?? suggest(state, refund ? "spent" : segment, name) ?? only;

  const change = (next: Segment) => {
    setSegment(next);
    setPicked(null);
    setRefund(false);
    setAdding(false);
  };

  const save = (event: React.FormEvent) => {
    event.preventDefault();
    if (!amount || wrongDate) return setTried(true);
    const entry: Entry = { segment, amount, name, category, refund, date, repeat: refund ? "never" : repeat, picked: picked !== null };
    update((s, day) => addEntry(s, entry, day));
    say(savedText(state, entry, today), true);
    onSaved(date > today ? monthOf(today) : monthOf(date));
  };

  return (
    <form onSubmit={save} noValidate aria-label="Add" className="pt-2">
      <h1 className="sr-only">Add</h1>
      <div role="group" aria-label="Kind" className="grid grid-cols-3 rounded-full border border-line bg-card p-1">
        {SEGMENTS.map(({ id, name: label }) => (
          <button key={id} type="button" aria-pressed={segment === id} onClick={() => change(id)} className={cn("h-11 rounded-full transition-colors", segment === id ? "bg-moss font-medium text-paper" : "text-slate")}>
            {label}
          </button>
        ))}
      </div>

      <div className="my-10 text-center">
        <label className="inline-flex max-w-full items-baseline justify-center font-display text-6xl">
          <span aria-hidden className={amountText ? undefined : "text-slate/50"}>$</span>
          <input
            autoFocus
            aria-label="Amount"
            inputMode="decimal"
            autoComplete="off"
            maxLength={10}
            placeholder="0"
            aria-invalid={tried && !amount}
            aria-describedby={tried && !amount ? "amount-error" : undefined}
            style={{ width: `${Math.max(1, amountText.length) + 0.2}ch` }}
            className="min-w-0 bg-transparent placeholder:text-slate/50 focus:outline-none"
            value={amountText}
            onChange={(e) => setAmountText(e.target.value)}
          />
        </label>
        {tried && !amount && (
          <p id="amount-error" role="alert" className="mt-2 text-sm text-clay">
            {AMOUNT_ERROR}
          </p>
        )}
      </div>

      <div className="space-y-7">
        <TextField label={NAME[segment].label} placeholder={NAME[segment].example} maxLength={80} value={name} onChange={setName} />

        {!(from && repeat !== "never") && (
          <div>
            <p className="mb-2 text-sm text-slate">{from ? "Income" : refund ? "Goes back into" : "Category"}</p>
            {from ? (
              <Chips
                label="Income"
                options={[...activeIncomes(state).filter((i) => i.frequency !== "once").map(({ id, name: label }) => ({ id, name: label })), { id: "", name: "Other" }, { id: REFUND, name: "Money back" }]}
                value={picked ?? ""}
                onChange={(id) => (id === REFUND ? (setRefund(true), setPicked(null), setRepeat("never")) : setPicked(id || null))}
              />
            ) : (
              <>
                <Chips
                  label="Category"
                  options={[...options.map(({ id, name: label }) => ({ id, name: label })), ...(refund ? [] : [{ id: NEW, name: "New category" }])]}
                  value={adding ? NEW : category}
                  onChange={(id) => (id === NEW ? setAdding(!adding) : (setAdding(false), setPicked(id)))}
                />
                {adding && (
                  <NewCategory
                    type={segment === "invest" ? "investing" : "spending"}
                    onAdd={(added) => {
                      update((s, day) => saveCategory(s, added, day));
                      setPicked(added.id);
                      setAdding(false);
                    }}
                  />
                )}
                {segment === "invest" && options.some((c) => c.type === "saving") && <p className="mt-2 text-sm text-slate">Savings categories count as kept, not invested.</p>}
                {refund && <TextButton onClick={() => (setRefund(false), setPicked(null))}>It&apos;s not money back</TextButton>}
              </>
            )}
          </div>
        )}

        <div>
          <TextField label="Date" type="date" min={FIRST_DAY} max={addDays(today, 731)} value={date} error={wrongDate && (tried || date) ? wrongDate : null} onChange={setDate} />
          {!wrongDate && <DateNote state={state} date={date} repeat={repeat} today={today} />}
        </div>

        {!refund && (
          <div>
            <p className="mb-2 text-sm text-slate">Repeat</p>
            <Chips label="Repeat" options={REPEATS} value={repeat} onChange={setRepeat} />
          </div>
        )}
        <Button primary type="submit" className="!h-14 w-full text-lg">
          Save
        </Button>
      </div>
    </form>
  );
}

function DateNote({ state, date, repeat, today }: { state: NudgeState; date: string; repeat: Repeat; today: string }) {
  const text =
    date > today
      ? `Counts on ${shortDay(date)}. Until then it's part of the forecast.`
      : repeat !== "never" && date < today
        ? "Fills in every one since then, and keeps going."
        : state.startedOn && date < state.startedOn
          ? "From before you set up Nudge, so your balance stays the same."
          : null;
  return text && <p className="mt-2 text-sm text-slate">{text}</p>;
}

function NewCategory({ type, onAdd }: { type: Category["type"]; onAdd: (category: Category) => void }) {
  const [name, setName] = useState("");
  const add = () => name.trim() && onAdd({ id: newId(), name: name.trim(), amount: 0, per: "month", type });
  return (
    <div className="settle mt-3 flex items-end gap-3" onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), add())}>
      <div className="min-w-0 flex-1">
        <TextField label="New category name" value={name} onChange={setName} />
      </div>
      <Button onClick={add}>Add it</Button>
    </div>
  );
}

function savedText(state: NudgeState, { segment, amount, name, category, date, repeat, refund }: Entry, today: string): string {
  const where = state.categories.find((c) => c.id === category)?.name ?? state.incomes.find((i) => i.id === category)?.name;
  const what = name.trim() || where;
  const verb = refund ? "back" : { spent: "spent", in: "in", invest: "invested" }[segment];
  const when = date > today ? `. It counts on ${shortDay(date)}` : date < today && repeat === "never" ? ` on ${shortDay(date)}` : "";
  return `${exactMoney(amount)} ${verb}${what ? `, ${what}` : ""}${when}${repeat === "never" ? "" : ". It repeats by itself from now on"}.`;
}
