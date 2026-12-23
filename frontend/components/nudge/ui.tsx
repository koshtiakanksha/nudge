"use client";

import { useEffect, useId, useState } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/format";
import type { Category, Per } from "@/lib/nudge/state";
import { parseMoney } from "@/lib/student-plan";

export const AMOUNT_ERROR = "Enter an amount like 120 or 120.50";

// 16px text stops iPhones from zooming in when a field is tapped.
const CONTROL = "h-11 w-full min-w-0 rounded-md border border-line bg-white px-3 text-base text-ink placeholder:text-slate/60";

export function Card({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("rounded-lg border border-line bg-white/60 p-4", className)}>{children}</div>;
}

export function Heading({ children }: { children: React.ReactNode }) {
  return <h2 className="mb-2 mt-6 font-display text-lg font-semibold">{children}</h2>;
}

/** The four sections, in the order they're shown. Income isn't a category, so it isn't here. */
export const TYPES: { type: Category["type"]; title: string }[] = [
  { type: "saving", title: "Savings" },
  { type: "investing", title: "Investments" },
  { type: "spending", title: "Spending" },
];

export const PER_TEXT: Record<Per, string> = { week: "week", biweekly: "2 weeks", month: "month", once: "one time" };

/** How much of an amount is used. Full and orange when it's over. */
export function Meter({ used, of, over }: { used: number; of: number; over: boolean }) {
  const share = over ? 1 : of > 0 ? Math.min(1, Math.max(0, used / of)) : 0;
  return (
    <div aria-hidden className="mt-1.5 h-2 overflow-hidden rounded-full bg-line">
      <div className={cn("h-full rounded-full", over ? "bg-clay" : "bg-moss")} style={{ width: `${share * 100}%` }} />
    </div>
  );
}

export function Button({ primary, className, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { primary?: boolean }) {
  return (
    <button
      type="button"
      className={cn(
        "h-11 rounded-md border px-4 text-base font-medium",
        primary ? "border-moss bg-moss text-paper hover:bg-moss2" : "border-moss/50 text-moss hover:bg-moss/5",
        className
      )}
      {...props}
    />
  );
}

export function RemoveButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Remove ${label}`}
      className="-mr-3 flex h-11 w-11 shrink-0 items-center justify-center text-slate hover:text-clay"
    >
      <X size={18} />
    </button>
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
}: {
  label: string;
  value: T;
  options: Record<T, string>;
  onChange: (value: T) => void;
}) {
  const id = useId();
  return (
    <Labelled id={id} label={label}>
      <select id={id} className={CONTROL} value={value} onChange={(e) => onChange(e.target.value as T)}>
        {(Object.keys(options) as T[]).map((key) => (
          <option key={key} value={key}>
            {options[key]}
          </option>
        ))}
      </select>
    </Labelled>
  );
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
}: {
  label: string;
  hideLabel?: boolean;
  value: number | null;
  allowNegative?: boolean;
  onSave: (amount: number) => void;
  /** For optional amounts: called when the field is emptied. */
  onClear?: () => void;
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
    if (onClear && typed.trim() === "") {
      setError(false);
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
      placeholder="0"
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
