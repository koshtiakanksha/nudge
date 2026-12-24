"use client";

import { useEffect, useId, useState } from "react";
import { cn } from "@/lib/format";
import type { Category, Per } from "@/lib/nudge/state";
import { parseMoney } from "@/lib/student-plan";

export const AMOUNT_ERROR = "Enter an amount like 120 or 120.50";

// 16px text stops iPhones from zooming in when a field is tapped.
export const CONTROL = "h-11 w-full min-w-0 rounded-md border border-line bg-card px-3 text-base text-ink placeholder:text-slate/60";

export function Card({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("rounded-lg border border-line bg-card p-5", className)}>{children}</div>;
}

export function Heading({ children }: { children: React.ReactNode }) {
  return <h2 className="mb-3 mt-10 text-sm font-medium text-slate">{children}</h2>;
}

/** What a category is for. Income isn't a category, so it isn't here. */
export const TYPES: { type: Category["type"]; title: string }[] = [
  { type: "spending", title: "Spending" },
  { type: "investing", title: "Investments" },
  { type: "saving", title: "Savings" },
];

export const PER_TEXT: Record<Per, string> = { week: "week", biweekly: "2 weeks", month: "month", once: "one time" };

/** Thin bar for how much of a goal or budget is used. Amber when it's over a limit, gray for a bill that's paid. */
export function Meter({ used, of, over = false, gray = false }: { used: number; of: number; over?: boolean; gray?: boolean }) {
  const share = over ? 1 : of > 0 ? Math.min(1, Math.max(0, used / of)) : 0;
  return (
    <div aria-hidden className="mt-2 h-1 overflow-hidden rounded-full bg-line">
      <div className={cn("grow-across h-full rounded-full", over ? "bg-amber" : gray ? "bg-slate/50" : "bg-moss")} style={{ width: `${share * 100}%` }} />
    </div>
  );
}

export function Button({ primary, className, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { primary?: boolean }) {
  return (
    <button
      type="button"
      className={cn(
        "h-11 rounded-full border px-5 text-base font-medium transition-colors",
        primary ? "border-moss bg-moss text-paper hover:bg-moss2" : "border-line text-ink hover:border-moss/50",
        className
      )}
      {...props}
    />
  );
}

/** A plain word that does something. */
export function TextButton({ className, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className={cn("h-11 text-sm font-medium text-moss underline-offset-4 hover:underline", className)} {...props} />;
}

/** Two or three choices side by side. */
export function Segments<T extends string>({ label, options, value, onChange }: { label: string; options: { id: T; name: string }[]; value: T; onChange: (value: T) => void }) {
  return (
    <div role="group" aria-label={label} className="flex rounded-full border border-line bg-card p-1">
      {options.map(({ id, name }) => (
        <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)} className={cn("h-11 flex-1 rounded-full transition-colors", value === id ? "bg-moss font-medium text-paper" : "text-slate")}>
          {name}
        </button>
      ))}
    </div>
  );
}

/** Choices as plain words. Tapping the chosen one again clears it, if that's allowed. */
export function Chips<T extends string>({ label, options, value, onChange }: { label: string; options: { id: T; name: string }[]; value: T | null; onChange: (value: T) => void }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map(({ id, name }) => (
        <button
          key={id}
          type="button"
          aria-pressed={value === id}
          onClick={() => onChange(id)}
          className={cn(
            "h-11 max-w-full truncate rounded-full border px-4 text-[15px] transition-colors",
            value === id ? "border-moss bg-moss font-medium text-paper" : "border-line bg-card text-ink hover:border-moss/50"
          )}
        >
          {name}
        </button>
      ))}
    </div>
  );
}

function Labelled({ id, label, error, children }: { id: string; label: string; error?: string | null; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1 block text-sm text-slate">
        {label}
      </label>
      {children}
      {error && (
        <p id={`${id}-error`} className="mt-1 text-sm text-clay">
          {error}
        </p>
      )}
    </div>
  );
}

export function TextField({
  label,
  error,
  onChange,
  ...props
}: { label: string; error?: string | null; onChange: (value: string) => void } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "onChange">) {
  const id = useId();
  return (
    <Labelled id={id} label={label} error={error}>
      <input
        id={id}
        autoComplete="off"
        maxLength={40}
        aria-invalid={!!error}
        aria-describedby={error ? `${id}-error` : undefined}
        className={cn(CONTROL, props.type === "date" && "appearance-none !px-1.5 tracking-tight min-[360px]:!px-3 min-[360px]:tracking-normal", error && "border-clay")}
        onChange={(e) => onChange(e.target.value)}
        {...props}
      />
    </Labelled>
  );
}

export function SelectField<T extends string>({
  label,
  value,
  options,
  onChange,
  hideLabel,
}: {
  label: string;
  value: T;
  options: Record<T, string>;
  onChange: (value: T) => void;
  hideLabel?: boolean;
}) {
  const id = useId();
  const select = (
      <select id={id} aria-label={hideLabel ? label : undefined} className={CONTROL} value={value} onChange={(e) => onChange(e.target.value as T)}>
        {(Object.keys(options) as T[]).map((key) => (
          <option key={key} value={key}>
            {options[key]}
          </option>
        ))}
      </select>
  );
  return hideLabel ? select : <Labelled id={id} label={label}>{select}</Labelled>;
}

const plain = (amount: number | null) => (amount === null ? "" : String(amount));

/** An amount that saves when you leave the field, so half-typed numbers never reach the plan. */
export function SavedAmount({
  label,
  hideLabel,
  value,
  allowNegative,
  onSave,
  onClear,
  placeholder = "0",
  zeroClears = false,
}: {
  label: string;
  hideLabel?: boolean;
  value: number | null;
  allowNegative?: boolean;
  onSave: (amount: number) => void;
  /** For optional amounts: called when the field is emptied. */
  onClear?: () => void;
  placeholder?: string;
  /** For limits, where 0 is the same as none. */
  zeroClears?: boolean;
}) {
  const id = useId();
  const [text, setText] = useState(plain(value));
  const [error, setError] = useState(false);
  useEffect(() => {
    setText(plain(value));
    setError(false);
  }, [value]);

  const save = (typed: string) => {
    const amount = parseMoney(typed, allowNegative);
    if (onClear && (typed.trim() === "" || (zeroClears && amount === 0))) {
      setError(false);
      setText("");
      if (value !== null) onClear();
      return;
    }
    if (amount === null) {
      // An untouched blank isn't a mistake.
      setError(typed.trim() !== "" || value !== null);
      return;
    }
    setError(false);
    setText(plain(amount));
    if (amount !== value) onSave(amount);
  };
  const input = (
    <input
      id={id}
      aria-label={hideLabel ? label : undefined}
      inputMode="decimal"
      autoComplete="off"
      maxLength={14}
      placeholder={placeholder}
      aria-invalid={error}
      aria-describedby={error && !hideLabel ? `${id}-error` : undefined}
      className={cn(CONTROL, error && "border-clay")}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={(e) => save(e.currentTarget.value)}
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
    />
  );
  return hideLabel ? input : <Labelled id={id} label={label} error={error ? AMOUNT_ERROR : null}>{input}</Labelled>;
}
