"use client";

import { useState } from "react";
import { removeCategory, saveCategory } from "@/lib/nudge/actions";
import { exactMoney } from "@/lib/nudge/money";
import { newId, OTHER, type Category } from "@/lib/nudge/state";
import { parseMoney } from "@/lib/student-plan";
import type { ListProps } from "./repeats";
import { AMOUNT_ERROR, Button, PER_TEXT, SelectField, TextButton, TextField, TYPES } from "./ui";

const NEW = "new";

/** Names only. Limits are under Budgets, and savings can have an amount to set aside. */
export function Categories({ state, update, say }: Omit<ListProps, "today">) {
  const [open, setOpen] = useState<string | null>(null);
  const items = state.categories.filter((c) => !c.removed && !c.next);
  const form = (category: Category | null) => <CategoryForm category={category} update={update} say={say} close={() => setOpen(null)} />;
  return (
    <>
      {TYPES.map(({ type, title }) => {
        const own = items.filter((c) => c.type === type);
        return (
          own.length > 0 && (
            <section key={type} aria-label={title} className="mb-4">
              <h3 className="text-sm text-slate">{title}</h3>
              <ul className="divide-y divide-line">
                {own.map((category) => (
                  <li key={category.id}>
                    <button type="button" aria-expanded={open === category.id} onClick={() => setOpen(open === category.id ? null : category.id)} className="flex min-h-11 w-full items-center justify-between gap-4 py-2 text-left">
                      <span className="min-w-0 break-words">{category.name}</span>
                      {type === "saving" && category.amount > 0 && (
                        <span className="shrink-0 text-sm text-slate">
                          {exactMoney(category.amount)} a {PER_TEXT[category.per]}
                        </span>
                      )}
                    </button>
                    {open === category.id && form(category)}
                  </li>
                ))}
              </ul>
            </section>
          )
        );
      })}
      {open === NEW ? form(null) : <Button onClick={() => setOpen(NEW)}>New category</Button>}
    </>
  );
}

export function CategoryForm({ category, update, say, close }: Pick<ListProps, "update" | "say"> & { category: Category | null; close: () => void }) {
  const [name, setName] = useState(category?.name ?? "");
  const [type, setType] = useState<Category["type"]>(category?.type ?? "spending");
  const [aside, setAside] = useState(category?.type === "saving" && category.amount > 0 ? String(category.amount) : "");
  const [tried, setTried] = useState(false);
  const amount = type !== "saving" ? (category?.type === type ? category.amount : 0) : aside.trim() ? parseMoney(aside) : 0;
  const isOther = category?.id === OTHER;

  const save = (event: React.FormEvent) => {
    event.preventDefault();
    if (!name.trim() || amount === null) return setTried(true);
    const saved: Category = { ...(category ?? { id: newId(), per: "month" as const }), name: name.trim(), amount, type };
    update((s, day) => saveCategory(s, saved, day));
    say(`Saved ${saved.name}.`, true);
    close();
  };

  return (
    <form onSubmit={save} noValidate aria-label={category ? `Edit ${category.name}` : "New category"} className="settle grid grid-cols-2 gap-3 pb-5 pt-1">
      <TextField label="Name" placeholder="Subscriptions" value={name} error={tried && !name.trim() ? "Add a name." : null} onChange={setName} />
      {!isOther && <SelectField label="Kind" value={type} options={Object.fromEntries(TYPES.map((t) => [t.type, t.title])) as Record<Category["type"], string>} onChange={setType} />}
      {type === "saving" && (
        <div className="col-span-2">
          <TextField label={`Set aside each ${PER_TEXT[category?.per ?? "month"]} (optional)`} inputMode="decimal" maxLength={14} placeholder="0" value={aside} error={tried && amount === null ? AMOUNT_ERROR : null} onChange={setAside} />
        </div>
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
