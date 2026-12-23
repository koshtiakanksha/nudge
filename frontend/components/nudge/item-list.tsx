"use client";

import { useState } from "react";
import { canMove, deleteLogItem, editLogItem } from "@/lib/nudge/actions";
import { loggable } from "@/lib/nudge/categories";
import { earlier, isDate, shortDay } from "@/lib/nudge/dates";
import { exactMoney } from "@/lib/nudge/money";
import { nameToLearn, OLDEST_DAYS } from "@/lib/nudge/quick-add";
import type { LogItem, NudgeState } from "@/lib/nudge/state";
import { recentItems } from "@/lib/nudge/week-view";
import { addDays } from "@/lib/runway";
import { parseMoney } from "@/lib/student-plan";
import { AMOUNT_ERROR, Button, Card, RemoveButton, SelectField, TextField } from "./ui";
import type { Say, Update } from "./use-nudge";

const AT_FIRST = 8;

interface Props {
  state: NudgeState;
  today: string;
  update: Update;
  say: Say;
}

/** Logged items, newest first. Tap one to change it. With a month, only that month's. */
export function ItemList({ state, today, update, say, month }: Props & { month?: string }) {
  const [editing, setEditing] = useState<string | null>(null);
  const [shown, setShown] = useState(AT_FIRST);
  const log = month ? state.log.filter((l) => l.date.startsWith(month)) : state.log;
  const items = recentItems({ ...state, log }, shown);
  const categoryOf = (item: LogItem) => state.categories.find((c) => c.id === item.category);
  const label = (item: LogItem) => {
    if (item.unsorted) return "To sort";
    if (item.kind === "planned") return "Planned";
    if (item.historyOnly) return "History only";
    if (item.kind === "income") return item.source ? "Added automatically" : "Extra money";
    const category = categoryOf(item);
    if (item.kind === "bill") return `${{ saving: "Saved", investing: "Invested", spending: "Paid" }[category?.type ?? "spending"]} automatically`;
    return category?.name ?? "Other";
  };
  return (
    <>
      <p className="mb-2 text-sm text-slate">Tap one to change it, like a bill that wasn&apos;t what you expected.</p>
      <Card className="py-1">
        <ul className="divide-y divide-line">
          {items.map((item) => (
            <li key={item.id} className="py-1">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  aria-expanded={editing === item.id}
                  aria-label={`Edit ${item.text}`}
                  onClick={() => setEditing(editing === item.id ? null : item.id)}
                  className="flex min-h-11 min-w-0 flex-1 items-center gap-3 py-1 text-left"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block break-words">{item.text}</span>
                    <span className="block text-sm text-slate">
                      {label(item)} · {shortDay(item.date)}
                    </span>
                  </span>
                  <span className="tabular-nums">{item.amount < 0 ? `+${exactMoney(-item.amount)}` : exactMoney(item.amount)}</span>
                </button>
                <RemoveButton
                  label={item.text}
                  onClick={() => {
                    update((s, day) => deleteLogItem(s, item.id, day));
                    say(`Deleted ${item.text}, ${exactMoney(Math.abs(item.amount))}.`, true);
                  }}
                />
              </div>
              {editing === item.id && <EditItem item={item} state={state} today={today} update={update} say={say} close={() => setEditing(null)} />}
            </li>
          ))}
        </ul>
        {log.length > shown && (
          <button type="button" onClick={() => setShown(shown + AT_FIRST)} className="h-11 w-full border-t border-line text-sm text-moss underline underline-offset-2">
            Show more
          </button>
        )}
      </Card>
    </>
  );
}

export function EditItem({ item, state, today, update, say, close }: Props & { item: LogItem; close: () => void }) {
  const [name, setName] = useState(item.text);
  const [amount, setAmount] = useState(String(Math.abs(item.amount)));
  const [date, setDate] = useState(item.date);
  const [category, setCategory] = useState(item.category);
  const [tried, setTried] = useState(false);
  const value = parseMoney(amount);
  const first = earlier(item.date, addDays(today, -OLDEST_DAYS));
  const wrongDate = !isDate(date) || date > today ? "Pick today or earlier." : date < first ? `Pick a date from ${shortDay(first)} on.` : null;

  const save = (event: React.FormEvent) => {
    event.preventDefault();
    const text = name.trim();
    if (!text || !value || wrongDate) return setTried(true);
    update((s, day) => editLogItem(s, item.id, { text, amount: item.amount < 0 ? -value : value, date, category }, day));
    const learns = category !== item.category && item.kind !== "match" && item.amount > 0 && nameToLearn(state, text);
    say(learns ? "Saved. I'll remember that category." : "Saved.");
    close();
  };

  return (
    <form onSubmit={save} noValidate aria-label={`Edit ${item.text}`} className="grid grid-cols-2 gap-3 pb-3 pt-1">
      <div className="col-span-2">
        <TextField label="Name" maxLength={80} value={name} error={tried && !name.trim() ? "Add a name." : null} onChange={setName} />
      </div>
      <TextField label="Amount" inputMode="decimal" maxLength={14} value={amount} error={tried && !value ? AMOUNT_ERROR : null} onChange={setAmount} />
      <TextField label="Date" type="date" min={first} max={today} value={date} error={tried ? wrongDate : null} onChange={setDate} />
      {canMove(item) && (
        <div className="col-span-2">
          <SelectField label="Category" value={category} options={Object.fromEntries(state.categories.filter((c) => c.id === item.category || loggable(state).includes(c)).map((c) => [c.id, c.name]))} onChange={setCategory} />
        </div>
      )}
      <Button primary type="submit">
        Save
      </Button>
      <Button onClick={close}>Cancel</Button>
    </form>
  );
}
