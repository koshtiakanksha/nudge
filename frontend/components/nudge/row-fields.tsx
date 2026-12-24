"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/format";
import { parseMoney } from "@/lib/student-plan";
import { CONTROL } from "./ui";
import type { Say } from "./use-nudge";

/** The parts of a row that's changed in place, for income and categories. */

export type Often = "week" | "biweekly" | "month";
const OFTEN: [Often, string][] = [
  ["week", "Weekly"],
  ["biweekly", "Every 2 weeks"],
  ["month", "Monthly"],
];

// One line on most phones. On the narrowest, the amount and how often go under the name.
export const ROW = "grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_1.75rem] items-center gap-x-2 gap-y-1 py-2 min-[370px]:grid-cols-[minmax(0,1fr)_5.5rem_6.5rem_1.75rem]";
export const NAME = "col-span-2 min-[370px]:col-span-1";

const SAID_MS = 500; // after the last key, so it's said once and not for every letter

/** One for every list, so a change in one can't replace the Undo of another. */
let timer: number | undefined;
const cancel = () => window.clearTimeout(timer);

/** Says "Saved" shortly after the last change. `cancel` keeps it from replacing another message. */
export function useSaved(say: Say) {
  useEffect(() => cancel, []);
  const saved = () => {
    cancel();
    timer = window.setTimeout(() => say("Saved", false, true), SAID_MS);
  };
  return { saved, cancel };
}

export const nameId = (id: string) => `name-${id}`;

/** Looks like plain text until it's tapped. Only a new row can be left without a name. */
export function NameField({ id, name, what, isNew, missing, onChange }: { id: string; name: string; what: string; isNew: boolean; /** The rest of a new row is filled in, but not this. */ missing: boolean; onChange: (name: string) => void }) {
  const [text, setText] = useState(name);
  const input = useRef<HTMLInputElement>(null);
  const before = useRef(name);
  useEffect(() => {
    if (document.activeElement !== input.current) setText(name); // changed somewhere else, such as by Undo
  }, [name]);
  const nameless = !text.trim() && missing;
  return (
    <input
      ref={input}
      id={nameId(id)}
      aria-label={name ? `Name of ${name}` : `New ${what} name`}
      aria-invalid={nameless}
      autoFocus={isNew && !name}
      autoComplete="off"
      enterKeyHint="done"
      maxLength={40}
      placeholder="Name"
      value={text}
      className={cn(NAME, "h-11 min-w-0 text-ellipsis rounded-md border border-transparent bg-transparent text-base placeholder:text-slate/60 focus:border-line focus:bg-card focus:px-2", nameless && "border-clay px-2")}
      onFocus={() => (before.current = name)}
      onChange={(e) => {
        setText(e.target.value);
        if (e.target.value.trim()) onChange(e.target.value.trim());
      }}
      onBlur={() => {
        if (text.trim()) return setText(text.trim());
        if (isNew) return name ? onChange("") : undefined;
        const old = before.current || name;
        setText(old);
        if (name !== old) onChange(old);
      }}
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
    />
  );
}

export function RemoveButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" aria-label={`Remove ${label}`} onClick={onClick} className="col-start-3 row-start-1 -mr-2 flex h-11 items-center justify-center text-xl leading-none text-slate hover:text-clay min-[370px]:col-start-4">
      ×
    </button>
  );
}

/** An amount that saves with every key. Empty is 0. Something that isn't an amount is left alone, and marked once you leave the field. */
export function LiveAmount({ label, value, placeholder, required = false, missing = false, onChange }: { label: string; value: number; placeholder: string; /** Can't be emptied once it's there. */ required?: boolean; /** The rest of a new row is filled in, but not this. */ missing?: boolean; onChange: (amount: number) => void }) {
  const show = (amount: number) => (amount > 0 ? String(amount) : "");
  const read = (typed: string) => (typed.trim() ? parseMoney(typed) : 0);
  const [text, setText] = useState(show(value));
  const [left, setLeft] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (document.activeElement !== input.current) setText(show(value));
  }, [value]);
  const wrong = read(text) === null;
  return (
    <input
      ref={input}
      aria-label={label}
      aria-invalid={wrong || missing}
      inputMode="decimal"
      autoComplete="off"
      maxLength={14}
      placeholder={placeholder}
      value={text}
      className={cn(CONTROL, "col-start-1 !px-2.5 min-[370px]:col-start-auto", wrong && left && "border-clay")}
      onFocus={() => setLeft(false)}
      onChange={(e) => {
        setText(e.target.value);
        const amount = read(e.target.value);
        if (amount !== null && amount !== value && !(required && amount === 0)) onChange(amount);
      }}
      onBlur={() => {
        setLeft(true);
        const amount = read(text);
        if (amount !== null) setText(show(required && amount === 0 ? value : amount));
      }}
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
    />
  );
}

/** The real list is on top but clear, so the words can be small without iPhones zooming in. */
export function OftenField({ label, value, onChange }: { label: string; value: Often; onChange: (value: Often) => void }) {
  return (
    <span className="relative flex h-11 items-center justify-between gap-1 rounded-md px-1 text-sm focus-within:outline focus-within:outline-2 focus-within:outline-moss">
      <span aria-hidden className="whitespace-nowrap">
        {OFTEN.find(([id]) => id === value)![1]}
      </span>
      <span aria-hidden className="mb-1 h-1.5 w-1.5 shrink-0 rotate-45 border-b border-r border-slate" />
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value as Often)} className="absolute inset-0 h-full w-full cursor-pointer text-base opacity-0">
        {OFTEN.map(([id, name]) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
    </span>
  );
}
