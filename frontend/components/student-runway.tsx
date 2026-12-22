"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Plus, X } from "lucide-react";
import { Card, CardLabel } from "@/components/card";
import { cn, formatCurrency } from "@/lib/format";
import { computeRunway, type RunwayInputs } from "@/lib/runway";
import {
  buildPlan,
  CUT_STEP,
  cutNeeded,
  emptyForm,
  formatDay,
  headline,
  incomeNote,
  isDueToday,
  loadForm,
  localToday,
  parseMoney,
  saveForm,
  STORAGE_KEY,
  type BillRow,
  type IncomeFrequency,
  type IncomeRow,
  type MonthlyBill,
  type StudentForm,
} from "@/lib/student-plan";

// text-base (16px) stops iPhones zooming in when a field is tapped.
const INPUT = "w-full min-w-0 h-12 rounded-md border border-line bg-white px-3 text-base text-ink";
const DAYS = Array.from({ length: 31 }, (_, i) => i + 1);
const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export function StudentRunway() {
  // Both depend on the visitor's device, so they're filled in after loading.
  const [today, setToday] = useState<string | null>(null);
  const [form, setForm] = useState<StudentForm | null>(null);
  const [canSave, setCanSave] = useState(true);
  const [cut, setCut] = useState(0);

  useEffect(() => {
    const now = localToday();
    setToday(now);
    let saved: StudentForm | null = null;
    try {
      saved = loadForm(window.localStorage, now);
    } catch {
      setCanSave(false); // the browser blocks localStorage altogether
    }
    setForm(saved ?? emptyForm(now));

    // A tab left open overnight should move on to the new day.
    const refresh = () => document.visibilityState === "visible" && setToday(localToday());
    document.addEventListener("visibilitychange", refresh);
    return () => document.removeEventListener("visibilitychange", refresh);
  }, []);

  const update = (changes: Partial<StudentForm>) => {
    if (!form) return;
    const next = { ...form, ...changes };
    setForm(next);
    try {
      setCanSave(saveForm(window.localStorage, next));
    } catch {
      setCanSave(false);
    }
  };

  const clear = () => {
    if (!today || !window.confirm("Clear everything you've entered?")) return;
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Nothing was saved.
    }
    setForm(emptyForm(today));
    setCut(0);
  };

  const plan = form && today ? buildPlan(form, today) : null;

  return (
    <div className="mx-auto max-w-5xl px-4 pb-28 sm:px-6 lg:pb-12">
      <header className="flex items-center justify-between py-4">
        <span className="font-display text-2xl font-semibold tracking-tight text-moss">Nudge</span>
        <Link href="/login" className="-mr-3 flex h-11 items-center px-3 text-sm text-moss hover:underline">
          Sign in
        </Link>
      </header>

      <main>
        <h1 className="mt-2 font-display text-3xl font-semibold sm:text-4xl">Will my money last the semester?</h1>
        <p className="mt-2 text-slate">No sign-up. Your numbers stay in this browser.</p>

        {!form || !today || !plan ? (
          <p className="mt-8 text-sm text-slate">Loading…</p>
        ) : (
          <div className="mt-6 grid items-start gap-6 lg:grid-cols-2">
            <div className="space-y-4">
              <FormFields form={form} today={today} errors={plan.errors} update={update} />
              <div className="flex items-center justify-between gap-4">
                <p className="text-sm text-slate">
                  {canSave ? "Saved in this browser only." : "This browser isn't letting us save, so this will be gone when you leave."}
                </p>
                <button type="button" onClick={clear} className="h-11 shrink-0 rounded-md border border-line px-4 text-sm hover:bg-line/40">
                  Clear
                </button>
              </div>
            </div>
            <div className="lg:sticky lg:top-6">
              {plan.ready ? (
                <Results inputs={plan.inputs} today={today} cut={cut} setCut={setCut} />
              ) : (
                <Card>
                  <p className="text-slate">
                    {Object.keys(plan.errors).length > 0
                      ? "Fix the highlighted fields to see your answer."
                      : "Enter your money now and weekly spending to see your answer."}
                  </p>
                </Card>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

// --- Form ---------------------------------------------------------------

function FormFields({
  form,
  today,
  errors,
  update,
}: {
  form: StudentForm;
  today: string;
  errors: Record<string, string>;
  update: (changes: Partial<StudentForm>) => void;
}) {
  const setIncome = (id: string, changes: Partial<IncomeRow>) =>
    update({ incomes: form.incomes.map((row) => (row.id === id ? { ...row, ...changes } : row)) });
  const setBill = (id: string, changes: Partial<BillRow>) =>
    update({ bills: form.bills.map((row) => (row.id === id ? { ...row, ...changes } : row)) });
  const [showMore, setShowMore] = useState(form.buffer !== "");
  const balanceIsOld = form.moneyNow !== "" && form.moneyNowOn !== today;

  return (
    <>
      <Card className="space-y-4">
        <Field label="Money in your account now" error={errors.moneyNow}>
          <MoneyInput value={form.moneyNow} onChange={(moneyNow) => update({ moneyNow, moneyNowOn: today })} />
        </Field>
        {balanceIsOld && (
          <div className="flex items-center justify-between gap-3 rounded-md bg-gold/10 px-3 py-2 text-sm">
            <p>You entered this on {formatDay(form.moneyNowOn)}. Is it still right?</p>
            <button type="button" onClick={() => update({ moneyNowOn: today })} className="h-11 shrink-0 px-2 font-medium text-moss">
              Yes
            </button>
          </div>
        )}
        <Field label="Weekly spending" hint="Food, transport, going out. Leave out rent and bills." error={errors.weeklySpending}>
          <MoneyInput value={form.weeklySpending} onChange={(weeklySpending) => update({ weeklySpending })} />
        </Field>
        <Field label="Semester ends" error={errors.endDate}>
          <input type="date" className={INPUT} min={today} value={form.endDate} onChange={(e) => update({ endDate: e.target.value })} />
        </Field>
      </Card>

      <Card className="space-y-4">
        <div>
          <h2 className="font-medium">Money coming in</h2>
          <p className="text-sm text-slate">Income from tomorrow onward. Anything that&apos;s already arrived belongs in your balance.</p>
        </div>
        {form.incomes.map((row, i) => (
          <Row key={row.id} label={`income ${i + 1}`} onRemove={() => update({ incomes: form.incomes.filter((r) => r.id !== row.id) })}>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Amount" error={errors[row.id]}>
                <MoneyInput value={row.amount} onChange={(amount) => setIncome(row.id, { amount })} />
              </Field>
              <Field label="How often">
                <select
                  className={INPUT}
                  value={row.frequency}
                  onChange={(e) => setIncome(row.id, { frequency: e.target.value as IncomeFrequency })}
                >
                  <option value="weekly">Weekly</option>
                  <option value="biweekly">Every 2 weeks</option>
                  <option value="monthly">Monthly</option>
                  <option value="once">One time</option>
                </select>
              </Field>
            </div>
            <Field label={row.frequency === "once" ? "Date" : "Next date"} note={incomeNote(row, form, today)}>
              <input type="date" className={INPUT} value={row.nextDate} onChange={(e) => setIncome(row.id, { nextDate: e.target.value })} />
            </Field>
          </Row>
        ))}
        <AddButton
          onClick={() => update({ incomes: [...form.incomes, { id: newId(), amount: "", frequency: "biweekly", nextDate: "" }] })}
        >
          Add income
        </AddButton>
      </Card>

      <Card className="space-y-4">
        <h2 className="font-medium">Rent and monthly bills</h2>
        <BillFields label="Rent" bill={form.rent} today={today} error={errors.rent} onChange={(changes) => update({ rent: { ...form.rent, ...changes } })} />
        {form.bills.map((bill, i) => (
          <Row key={bill.id} label={bill.name || `bill ${i + 1}`} onRemove={() => update({ bills: form.bills.filter((b) => b.id !== bill.id) })}>
            <Field label="Bill name">
              <input className={INPUT} placeholder="Phone" maxLength={60} value={bill.name} onChange={(e) => setBill(bill.id, { name: e.target.value })} />
            </Field>
            <BillFields label="Amount" bill={bill} today={today} error={errors[bill.id]} onChange={(changes) => setBill(bill.id, changes)} />
          </Row>
        ))}
        <AddButton onClick={() => update({ bills: [...form.bills, { id: newId(), name: "", amount: "", day: 1 }] })}>Add a bill</AddButton>
      </Card>

      <details className="rounded-lg border border-line bg-white/60 px-5" open={showMore} onToggle={(e) => setShowMore(e.currentTarget.open)}>
        <summary className="flex h-12 cursor-pointer items-center text-sm font-medium">More options</summary>
        <div className="pb-5">
          <Field label="Keep this much untouched" hint="A cushion we leave out of what's safe to spend." error={errors.buffer}>
            <MoneyInput value={form.buffer} onChange={(buffer) => update({ buffer })} />
          </Field>
        </div>
      </details>
    </>
  );
}

function BillFields({
  label,
  bill,
  today,
  error,
  onChange,
}: {
  label: string;
  bill: MonthlyBill;
  today: string;
  error?: string;
  onChange: (changes: Partial<MonthlyBill>) => void;
}) {
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-3">
        <Field label={label} error={error}>
          <MoneyInput value={bill.amount} onChange={(amount) => onChange({ amount })} />
        </Field>
        <Field label="Day of month">
          <select className={INPUT} value={bill.day} onChange={(e) => onChange({ day: Number(e.target.value) })}>
            {DAYS.map((day) => (
              <option key={day} value={day}>
                {day}
              </option>
            ))}
          </select>
        </Field>
      </div>
      {!!parseMoney(bill.amount) && isDueToday(bill, today) && (
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input
            type="checkbox"
            className="h-5 w-5 accent-moss"
            checked={bill.paidOn === today}
            onChange={(e) => onChange({ paidOn: e.target.checked ? today : undefined })}
          />
          This is due today. I&apos;ve already paid it.
        </label>
      )}
    </div>
  );
}

function Field({
  label,
  hint,
  note,
  error,
  children,
}: {
  label: string;
  hint?: string;
  note?: string | null;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block min-w-0">
      <span className="mb-1 block text-sm font-medium">{label}</span>
      {children}
      {hint && !error && <span className="mt-1 block text-sm text-slate">{hint}</span>}
      {note && <span className="mt-1 block text-sm text-clay">{note}</span>}
      {error && <span className="mt-1 block text-sm text-clay">{error}</span>}
    </label>
  );
}

function MoneyInput({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <span className="relative block">
      <span aria-hidden className="absolute left-3 top-1/2 -translate-y-1/2 text-slate">
        $
      </span>
      <input
        inputMode="decimal"
        autoComplete="off"
        maxLength={14}
        placeholder="0"
        className={cn(INPUT, "pl-7")}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </span>
  );
}

function Row({ label, onRemove, children }: { label: string; onRemove: () => void; children: React.ReactNode }) {
  return (
    <div className="relative space-y-3 border-t border-line pt-4">
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Remove ${label}`}
        className="absolute -right-3 top-0 z-10 flex h-11 w-11 items-center justify-center text-slate hover:text-clay"
      >
        <X size={18} />
      </button>
      {children}
    </div>
  );
}

function AddButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex h-12 w-full items-center justify-center gap-2 rounded-md border border-dashed border-moss/50 text-sm font-medium text-moss hover:bg-moss/5"
    >
      <Plus size={16} /> {children}
    </button>
  );
}

// --- Results ------------------------------------------------------------

function Results({
  inputs,
  today,
  cut,
  setCut,
}: {
  inputs: RunwayInputs;
  today: string;
  cut: number;
  setCut: (cut: number) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [inView, setInView] = useState(true);
  useEffect(() => {
    if (!ref.current) return;
    const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);

  const maxCut = Math.ceil(inputs.weeklySpending / CUT_STEP) * CUT_STEP;
  const appliedCut = Math.min(cut, maxCut);
  const spending = Math.max(inputs.weeklySpending - appliedCut, 0);
  const result = computeRunway({ ...inputs, weeklySpending: spending });
  const answer = headline(result, inputs.endDate, today);
  const needed = cutNeeded(inputs);
  const buffer = inputs.buffer ?? 0;
  const safe = result.safeToSpendPerWeek;
  const bufferIsWhy = safe === 0 && buffer > 0 && computeRunway({ ...inputs, buffer: 0 }).safeToSpendPerWeek > 0;
  const good = answer.tone === "good";

  return (
    <div ref={ref} id="answer" className="scroll-mt-4 space-y-4">
      <Card className={good ? "border-moss/30 bg-moss/5" : "border-clay/30 bg-clay/5"}>
        {appliedCut > 0 && <p className="mb-1 text-sm text-slate">If you spend {formatCurrency(spending)} a week</p>}
        <p aria-live="polite" className={cn("font-display text-3xl font-semibold leading-tight", good ? "text-moss" : "text-clay")}>
          {answer.text}
        </p>
      </Card>

      <div className="grid grid-cols-2 gap-4">
        <Card>
          <CardLabel>Safe to spend this week</CardLabel>
          <p className="font-display text-2xl font-semibold">{formatCurrency(safe)}</p>
          <p className="mt-1 text-sm text-slate">
            {safe > 0
              ? `You can spend this every week until ${formatDay(inputs.endDate)}${buffer > 0 ? ` and keep ${formatCurrency(buffer)} untouched` : ""}.`
              : bufferIsWhy
                ? `Nothing is safe to spend if you keep ${formatCurrency(buffer)} untouched.`
                : "Nothing is safe to spend. Your money doesn't cover your bills."}
          </p>
        </Card>
        <Card>
          <CardLabel>Lowest point</CardLabel>
          <p className={cn("font-display text-2xl font-semibold", result.lowestBalance < 0 && "text-clay")}>
            {formatCurrency(result.lowestBalance)}
          </p>
          <p className="mt-1 text-sm text-slate">on {formatDay(result.lowestBalanceDate)}</p>
        </Card>
      </div>

      {maxCut > 0 && (
        <Card>
          <label htmlFor="cut" className="block font-medium">
            Spend {formatCurrency(Math.min(appliedCut, inputs.weeklySpending))} less a week
          </label>
          <input
            id="cut"
            type="range"
            min={0}
            max={maxCut}
            step={CUT_STEP}
            value={appliedCut}
            onChange={(e) => setCut(Number(e.target.value))}
            className="mt-2 h-11 w-full accent-moss"
          />
          {needed === null ? (
            <p className="text-sm text-slate">Spending less won&apos;t be enough on its own. You&apos;d need more income or lower bills.</p>
          ) : needed > 0 ? (
            <div className="flex items-center justify-between gap-3 text-sm">
              <p className="text-slate">Spend {formatCurrency(Math.min(needed, inputs.weeklySpending))} less a week and your money lasts.</p>
              {appliedCut !== needed && (
                <button type="button" onClick={() => setCut(needed)} className="h-11 shrink-0 px-2 font-medium text-moss">
                  Try it
                </button>
              )}
            </div>
          ) : null}
        </Card>
      )}

      {!inView && (
        <a
          href="#answer"
          className={cn(
            "fixed inset-x-0 bottom-0 z-20 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 text-center font-medium text-paper lg:hidden",
            good ? "bg-moss" : "bg-clay"
          )}
        >
          {answer.text}
        </a>
      )}
    </div>
  );
}
