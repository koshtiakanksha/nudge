"use client";

import { useState } from "react";
import { removeCategory, saveCategory } from "@/lib/nudge/actions";
import { activeCategories } from "@/lib/nudge/categories";
import { shortDay } from "@/lib/nudge/dates";
import { exactMoney } from "@/lib/nudge/money";
import { makeBill } from "@/lib/nudge/schedule";
import { newId, OTHER, type Category, type NudgeState, type Per } from "@/lib/nudge/state";
import { parseMoney } from "@/lib/student-plan";
import { firstDay, inRange, lastDay, oneTimeAdded, oneTimeNote } from "./one-time";
import { AMOUNT_ERROR, Button, Card, PER_TEXT, SelectField, TextField, TYPES } from "./ui";
import type { Say, Update } from "./use-nudge";

const NEW = "new";

interface Props {
  state: NudgeState;
  today: string;
  update: Update;
  say: Say;
}

const TEXT: Record<Category["type"], { empty: string; add: string; example: string }> = {
  saving: { empty: "None yet. Add one to set money aside, like an emergency fund.", add: "Add savings", example: "Emergency fund" },
  investing: { empty: "None yet. Add what you invest, like an index fund.", add: "Add an investment", example: "Index fund" },
  spending: { empty: "None yet.", add: "Add spending", example: "Electricity" },
};

/** One section's list. Tap one to change it. */
export function Categories({ state, today, update, say, type }: Props & { type: Category["type"] }) {
  const items = activeCategories(state).filter((c) => c.type === type);
  const [open, setOpen] = useState<string | null>(null);
  const form = (category: Category | null) => <CategoryForm category={category} section={type} today={today} end={state.end} update={update} say={say} close={() => setOpen(null)} />;
  return (
    <>
      {items.length === 0 && <Card className="text-sm text-slate">{TEXT[type].empty}</Card>}
      <Card className={items.length === 0 ? "hidden" : "py-1"}>
        <ul className="divide-y divide-line">
          {items.map((category) => (
            <li key={category.id}>
              <button
                type="button"
                aria-expanded={open === category.id}
                onClick={() => setOpen(open === category.id ? null : category.id)}
                className="flex min-h-11 w-full items-center gap-3 py-2 text-left"
              >
                <span className="min-w-0 flex-1">
                  <span className="block break-words font-medium">{category.name}</span>
                  <span className="block text-sm text-slate">{describe(category)}</span>
                </span>
                <span className="shrink-0">
                  {exactMoney(category.amount)} <span className="text-sm text-slate">{category.per !== "once" && "/"}{PER_TEXT[category.per]}</span>
                </span>
              </button>
              {open === category.id && form(category)}
            </li>
          ))}
        </ul>
      </Card>
      {open === NEW ? (
        <Card className="mt-3 pb-1">
          <h3 className="mb-2 font-medium">{TEXT[type].add}</h3>
          {form(null)}
        </Card>
      ) : (
        <Button className="mt-3 w-full" onClick={() => setOpen(NEW)}>
          {TEXT[type].add}
        </Button>
      )}
    </>
  );
}

function describe({ type, next }: Category): string {
  if (!next) return type === "spending" ? "You log it" : "You add it";
  return `${{ saving: "Saves", investing: "Invests", spending: "Pays" }[type]} itself ${shortDay(next)}`;
}

export function CategoryForm({ category, section = "spending", today, end, update, say, close }: Omit<Props, "state"> & { end: string; category: Category | null; section?: Category["type"]; close: () => void }) {
  const [name, setName] = useState(category?.name ?? "");
  const [amountText, setAmountText] = useState(category ? String(category.amount) : "");
  const [per, setPer] = useState<Per>(category?.per ?? "month");
  const [type, setType] = useState<Category["type"]>(category?.type ?? section);
  const [next, setNext] = useState(category?.next ?? "");
  const [tried, setTried] = useState(false);
  const amount = parseMoney(amountText);
  const isOther = category?.id === OTHER;
  const once = per === "once";
  // Something that repeats can't become history. It has to be added as one-time from the start.
  const pastAllowed = once && (!category || category.per === "once");
  const wrongDate = (next === "" && !once) || inRange(next, today, pastAllowed) ? null : pastAllowed ? "Pick a date within two years." : once ? "Pick a date after today." : "Pick a date after today, or clear it.";
  const wrongPer = per === "biweekly" && next === "" ? "Add a due date, or pick another." : null;

  const save = (event: React.FormEvent) => {
    event.preventDefault();
    if (!name.trim() || amount === null || (once && !amount) || wrongDate || wrongPer) return setTried(true);
    const id = category?.id ?? newId();
    const sameDates = category?.next === next && category.per === per;
    const saved: Category =
      next === ""
        ? { id, name: name.trim(), amount, per, type }
        : // An unchanged date keeps its day, so the 31st stays the 31st after February.
          { ...makeBill(id, name.trim(), amount, per, next, type), ...(sameDates && category.dayOfMonth ? { dayOfMonth: category.dayOfMonth } : {}) };
    update((s, day) => saveCategory(s, saved, day));
    say(once ? oneTimeAdded(saved.name, next, today) : category ? `Saved ${saved.name}.` : `Added ${saved.name}.`);
    close();
  };

  return (
    <form onSubmit={save} noValidate aria-label={category ? `Edit ${category.name}` : "New category"} className="grid grid-cols-2 gap-3 pb-3">
      <TextField label="Name" placeholder={TEXT[type].example} value={name} error={tried && !name.trim() ? "Add a name." : null} onChange={setName} />
      <TextField label="Amount" inputMode="decimal" maxLength={14} placeholder="0" value={amountText} error={tried && (amount === null || (once && !amount)) ? AMOUNT_ERROR : null} onChange={setAmountText} />
      <div>
        <SelectField
          label="How often"
          value={per}
          options={{ week: "Every week", month: "Every month", ...(isOther ? {} : { once: "One time" }), ...(category?.per === "biweekly" ? { biweekly: "Every 2 weeks" } : {}) } as Record<Per, string>}
          onChange={setPer}
        />
        {tried && wrongPer && <p className="mt-1 text-sm text-clay">{wrongPer}</p>}
      </div>
      {!isOther && (
        <>
          <SelectField label="Section" value={type} options={Object.fromEntries(TYPES.map((t) => [t.type, t.title])) as Record<Category["type"], string>} onChange={setType} />
          <div className="col-span-2">
            <TextField label={once ? "Date" : "Due date (optional)"} type="date" min={firstDay(today, pastAllowed)} max={lastDay(today)} value={next} error={tried ? wrongDate : null} onChange={setNext} />
            <p className="mt-1 text-sm text-slate">
              {once ? oneTimeNote(next, today, end) : next
                ? "It pays itself on this day. If the amount varies, put an estimate and fix it after, under Recent on This week."
                : type !== "spending"
                  ? "Without one, add it yourself each time, like a purchase."
                  : "Leave empty for everyday spending like groceries."}
            </p>
          </div>
        </>
      )}
      <Button primary type="submit" className={isOther ? "mt-6" : undefined}>
        Save
      </Button>
      {category && !isOther ? (
        <Button
          onClick={() => {
            update((s, day) => removeCategory(s, category.id, day));
            say(`Removed ${category.name}.`, true);
            close();
          }}
        >
          Remove
        </Button>
      ) : (
        <Button onClick={close}>Cancel</Button>
      )}
    </form>
  );
}
