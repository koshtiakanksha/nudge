"use client";

import { useState } from "react";
import { removeCategory, saveCategory } from "@/lib/nudge/actions";
import { activeCategories } from "@/lib/nudge/categories";
import { isDate, shortDay } from "@/lib/nudge/dates";
import { exactMoney } from "@/lib/nudge/money";
import { makeBill } from "@/lib/nudge/schedule";
import { newId, OTHER, type Category, type NudgeState, type Per } from "@/lib/nudge/state";
import { addDays } from "@/lib/runway";
import { parseMoney } from "@/lib/student-plan";
import { AMOUNT_ERROR, Button, Card, PER_TEXT, SelectField, TextField } from "./ui";
import type { Update } from "./use-nudge";

const MAX_DAYS = 731;
const NEW = "new";

interface Props {
  state: NudgeState;
  today: string;
  update: Update;
  say: (message: string) => void;
}

/** One list for everything money goes to. Tap one to change it. */
export function Categories({ state, today, update, say }: Props) {
  const [open, setOpen] = useState<string | null>(null);
  const form = (category: Category | null) => <CategoryForm category={category} today={today} update={update} say={say} close={() => setOpen(null)} />;
  return (
    <>
      <Card className="py-1">
        <ul className="divide-y divide-line">
          {activeCategories(state).map((category) => (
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
                  {exactMoney(category.amount)} <span className="text-sm text-slate">/{PER_TEXT[category.per]}</span>
                </span>
              </button>
              {open === category.id && form(category)}
            </li>
          ))}
        </ul>
      </Card>
      {open === NEW ? (
        <Card className="mt-3 pb-1">
          <h3 className="mb-2 font-medium">Add a category</h3>
          {form(null)}
        </Card>
      ) : (
        <Button className="mt-3 w-full" onClick={() => setOpen(NEW)}>
          Add a category
        </Button>
      )}
    </>
  );
}

function describe({ type, next }: Category): string {
  if (!next) return type === "saving" ? "Saving" : "Spending";
  return type === "saving" ? `Saves itself ${shortDay(next)}` : `Pays itself ${shortDay(next)}`;
}

export function CategoryForm({ category, today, update, say, close }: Omit<Props, "state"> & { category: Category | null; close: () => void }) {
  const [name, setName] = useState(category?.name ?? "");
  const [amountText, setAmountText] = useState(category ? String(category.amount) : "");
  const [per, setPer] = useState<Per>(category?.per ?? "month");
  const [type, setType] = useState<Category["type"]>(category?.type ?? "spending");
  const [next, setNext] = useState(category?.next ?? "");
  const [tried, setTried] = useState(false);
  const amount = parseMoney(amountText);
  const isOther = category?.id === OTHER;
  const wrongDate = next === "" || (isDate(next) && next > today && next <= addDays(today, MAX_DAYS)) ? null : "Pick a date after today, or clear it.";
  const wrongPer = per === "biweekly" && next === "" ? "Pick week or month, or add a due date." : null;

  const save = (event: React.FormEvent) => {
    event.preventDefault();
    if (!name.trim() || amount === null || wrongDate || wrongPer) return setTried(true);
    const id = category?.id ?? newId();
    const sameDates = category?.next === next && category.per === per;
    const saved: Category =
      next === ""
        ? { id, name: name.trim(), amount, per, type }
        : // An unchanged date keeps its day, so the 31st stays the 31st after February.
          { ...makeBill(id, name.trim(), amount, per, next, type), ...(sameDates && category.dayOfMonth ? { dayOfMonth: category.dayOfMonth } : {}) };
    update((s, day) => saveCategory(s, saved, day));
    say(category ? `Saved ${saved.name}.` : `Added ${saved.name}.`);
    close();
  };

  return (
    <form onSubmit={save} noValidate aria-label={category ? `Edit ${category.name}` : "New category"} className="grid grid-cols-2 gap-3 pb-3">
      <TextField label="Name" placeholder="Electricity" value={name} error={tried && !name.trim() ? "Add a name." : null} onChange={setName} />
      <TextField label="Amount" inputMode="decimal" maxLength={14} placeholder="0" value={amountText} error={tried && amount === null ? AMOUNT_ERROR : null} onChange={setAmountText} />
      <div>
        <SelectField
          label="Per"
          value={per}
          options={{ week: "Week", month: "Month", ...(category?.per === "biweekly" ? { biweekly: "2 weeks" } : {}) } as Record<Per, string>}
          onChange={setPer}
        />
        {tried && wrongPer && <p className="mt-1 text-sm text-clay">{wrongPer}</p>}
      </div>
      {!isOther && (
        <>
          <SelectField label="Type" value={type} options={{ spending: "Spending", saving: "Saving" }} onChange={setType} />
          <div className="col-span-2">
            <TextField label="Due date (optional)" type="date" min={addDays(today, 1)} max={addDays(today, MAX_DAYS)} value={next} error={tried ? wrongDate : null} onChange={setNext} />
            <p className="mt-1 text-sm text-slate">
              {next
                ? "It pays itself on this day. If the amount varies, put an estimate and fix it after, under Recent on This week."
                : type === "saving"
                  ? "Without one, add it yourself when you save, like a purchase."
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
            say(`Removed ${category.name}.`);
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
