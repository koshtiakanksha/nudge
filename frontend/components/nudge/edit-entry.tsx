"use client";

import { useState } from "react";
import { canMove, deleteLogItem, editLogItem, sortItem } from "@/lib/nudge/actions";
import { isDate } from "@/lib/nudge/dates";
import { FIRST_DAY } from "@/lib/nudge/entry";
import { exactMoney } from "@/lib/nudge/money";
import { nameToLearn, UNNAMED } from "@/lib/nudge/quick-add";
import type { LogItem, NudgeState } from "@/lib/nudge/state";
import { parseMoney } from "@/lib/student-plan";
import { AMOUNT_ERROR, Button, Chips, TextField } from "./ui";
import type { Say, Update } from "./use-nudge";

interface Props {
  item: LogItem;
  state: NudgeState;
  today: string;
  update: Update;
  say: Say;
  close: () => void;
}

/** Everything about one entry can be changed, and it can be deleted. */
export function EditEntry({ item, state, today, update, say, close }: Props) {
  const [name, setName] = useState(item.text === UNNAMED ? "" : item.text);
  const [amount, setAmount] = useState(String(Math.abs(item.amount)));
  const [date, setDate] = useState(item.date);
  const [category, setCategory] = useState(item.unsorted ? null : item.category);
  const [tried, setTried] = useState(false);
  const value = parseMoney(amount);
  const wrongDate = !isDate(date) || date > today ? "Pick today or earlier." : date < FIRST_DAY ? "Pick a date from 2000 on." : null;
  const options = state.categories.filter((c) => c.id === item.category || (!c.removed && !c.next));

  const repeats = [...state.categories.filter((c) => c.next && c.per !== "once" && item.kind === "bill" && c.into === item.category), ...state.incomes.filter((i) => i.id === item.source && i.frequency !== "once")].some(
    (r) => !r.removed && r.name === item.text
  );

  const save = (event: React.FormEvent) => {
    event.preventDefault();
    if (!value || wrongDate) return setTried(true);
    const text = name.trim() || UNNAMED;
    const moved = category !== null && category !== item.category;
    update((s, day) => {
      const sorted = item.unsorted && category ? sortItem(s, item.id, category, day) : s;
      return editLogItem(sorted, item.id, { text, amount: item.amount < 0 ? -value : value, date, category: category ?? item.category }, day);
    });
    say(moved && item.kind !== "match" && item.amount > 0 && nameToLearn(state, text) ? "Saved. That category is remembered." : "Saved.");
    close();
  };

  return (
    <form onSubmit={save} noValidate aria-label="Edit entry" className="settle space-y-4 pb-5 pt-1">
      <TextField label="Name" maxLength={80} value={name} onChange={setName} />
      <div className="grid grid-cols-2 gap-3">
        <TextField label="Amount" inputMode="decimal" maxLength={14} value={amount} error={tried && !value ? AMOUNT_ERROR : null} onChange={setAmount} />
        <TextField label="Date" type="date" min={FIRST_DAY} max={today} value={date} error={tried ? wrongDate : null} onChange={setDate} />
      </div>
      {canMove(item) && <Chips label="Category" options={options} value={category} onChange={setCategory} />}
      {repeats && <p className="text-sm text-slate">This one repeats. Changes here are only for this entry. To stop it, go to Settings, then {item.kind === "income" ? "Income" : "Repeats"}.</p>}
      <div className="flex flex-wrap items-center gap-2">
        <Button primary type="submit">
          Save
        </Button>
        <Button onClick={close}>Cancel</Button>
        <Button
          className="ml-auto !border-clay/50 !text-clay"
          onClick={() => {
            update((s, day) => deleteLogItem(s, item.id, day));
            say(`Deleted ${exactMoney(Math.abs(item.amount))}.`, true);
            close();
          }}
        >
          Delete
        </Button>
      </div>
    </form>
  );
}
