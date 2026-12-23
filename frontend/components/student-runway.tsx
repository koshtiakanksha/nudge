"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { cn, formatCurrency } from "@/lib/format";
import { balanceSeries, limitNote, missingInfo, ordinal, pickedDay, safeText, sparkline, tightestText } from "@/lib/home-view";
import { addDays, computeRunway, type RunwayInputs } from "@/lib/runway";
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

const DAY_OPTIONS = Array.from({ length: 31 }, (_, i) => ({ value: String(i + 1), label: ordinal(i + 1) }));
const FREQUENCY_OPTIONS: { value: IncomeFrequency; label: string }[] = [
  { value: "weekly", label: "every week" },
  { value: "biweekly", label: "every 2 weeks" },
  { value: "monthly", label: "every month" },
  { value: "once", label: "one time" },
];
const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
const blankIncome = (id: string): IncomeRow => ({ id, amount: "", frequency: "biweekly", nextDate: "" });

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
    setCut(0); // a cut chosen for the old numbers would be misleading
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
  const missing = form ? missingInfo(form) : null;

  return (
    <div className="mx-auto max-w-lg px-4 pb-6">
      <header className="flex items-center justify-between">
        <span className="font-display text-xl font-semibold tracking-tight text-moss">Nudge</span>
        <Link href="/" className="my-1.5 flex h-11 items-center rounded-full border border-moss/50 px-4 text-sm font-medium text-moss hover:bg-moss/5">
          See the full plan
        </Link>
      </header>

      <main>
        <h1 className="font-display text-[1.375rem] font-semibold leading-tight sm:text-3xl">Will my money last the semester?</h1>
        <p className="mt-1 text-sm text-slate">No sign-up. Your numbers stay in this browser.</p>

        {!form || !today || !plan ? (
          <p className="mt-6 text-sm text-slate">Loading…</p>
        ) : (
          <>
            <Sentence form={form} today={today} errors={plan.errors} update={update} />

            {plan.ready && !missing ? (
              <Answer inputs={plan.inputs} today={today} cut={cut} setCut={setCut} />
            ) : (
              <p className="rounded-lg border border-dashed border-line px-4 py-3 text-slate">
                {Object.keys(plan.errors).length > 0 ? "Fix the highlighted blank to see your answer." : missing}
              </p>
            )}

            <div className="mt-3 flex items-center justify-between gap-4 text-sm text-slate">
              <p>{canSave ? "Saved in this browser only." : "This browser isn't letting us save, so this will be gone when you leave."}</p>
              <button type="button" onClick={clear} className="-mr-3 h-11 shrink-0 px-3 underline underline-offset-2 hover:text-ink">
                Clear
              </button>
            </div>
          </>
        )}
      </main>
    </div>
  );
}

// --- The sentence -------------------------------------------------------

function Sentence({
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
  const [adding, setAdding] = useState(false);
  const [cushionAdded, setCushionAdded] = useState(false);

  // The sentence always has one income blank, even before anything is saved for it.
  const incomes = form.incomes.length > 0 ? form.incomes : [blankIncome("first")];
  const setIncome = (id: string, changes: Partial<IncomeRow>) =>
    update({ incomes: incomes.map((row) => (row.id === id ? { ...row, ...changes } : row)) });
  const setBill = (id: string, changes: Partial<BillRow>) =>
    update({ bills: form.bills.map((row) => (row.id === id ? { ...row, ...changes } : row)) });
  const setRent = (changes: Partial<MonthlyBill>) => update({ rent: { ...form.rent, ...changes } });

  const noRent = parseMoney(form.rent.amount) === 0; // "I don't pay rent" is stored as $0
  const showCushion = cushionAdded || form.buffer !== "";
  const balanceIsOld = form.moneyNow !== "" && form.moneyNowOn !== today;

  const income = (row: IncomeRow, start: string, name: string) => (
    <>
      {start} <Money label={`${name} amount`} value={row.amount} error={errors[row.id]} onChange={(amount) => setIncome(row.id, { amount })} />{" "}
      <Choice
        label={`${name}: how often`}
        value={row.frequency}
        options={FREQUENCY_OPTIONS}
        onChange={(value) => setIncome(row.id, { frequency: value as IncomeFrequency })}
      />
      {row.frequency === "once" ? " on " : ", next on "}
      <DatePick label={`${name}: next date`} value={row.nextDate} today={today} min={addDays(today, 1)} onChange={(nextDate) => setIncome(row.id, { nextDate })} after="." />
      <Note error={errors[row.id]} note={row.nextDate ? incomeNote(row, form, today) : null} />
    </>
  );
  const dayOf = (bill: MonthlyBill, name: string, onChange: (changes: Partial<MonthlyBill>) => void) => (
    <span className="whitespace-nowrap">
      on the{" "}
      <Choice label={`${name}: day of the month`} value={String(bill.day)} options={DAY_OPTIONS} onChange={(day) => onChange({ day: Number(day) })} />.
    </span>
  );
  const paidTick = (bill: MonthlyBill, onChange: (changes: Partial<MonthlyBill>) => void) =>
    !!parseMoney(bill.amount) &&
    isDueToday(bill, today) && (
      <Tick checked={bill.paidOn === today} onChange={(paid) => onChange({ paidOn: paid ? today : undefined })}>
        That&apos;s today. I&apos;ve already paid it.
      </Tick>
    );

  const add = (changes: Partial<StudentForm>) => {
    update(changes);
    setAdding(false);
  };

  return (
    <div className="mt-1 text-lg leading-[2.75rem]">
      <div>
        I have <Money label="Money you have now" value={form.moneyNow} error={errors.moneyNow} onChange={(moneyNow) => update({ moneyNow, moneyNowOn: today })} /> right now.
        <Note error={errors.moneyNow} />
        {balanceIsOld && (
          <div className="flex items-center justify-between gap-3 rounded-md bg-gold/10 px-3 text-sm">
            <p>You entered this on {formatDay(form.moneyNowOn)}. Still right?</p>
            <button type="button" onClick={() => update({ moneyNowOn: today })} className="h-11 shrink-0 px-3 font-medium text-moss">
              Yes
            </button>
          </div>
        )}
      </div>

      <div>{income(incomes[0], "I get", "Income")}</div>

      <div>
        Rent is <Money label="Rent" value={form.rent.amount} error={errors.rent} onChange={(amount) => setRent({ amount })} after={noRent ? "." : undefined} />{" "}
        {!noRent && dayOf(form.rent, "Rent", setRent)}
        <Note error={errors.rent} />
        <Tick checked={noRent} onChange={(checked) => setRent({ amount: checked ? "0" : "" })}>
          I don&apos;t pay rent
        </Tick>
        {paidTick(form.rent, setRent)}
      </div>

      <div>
        I spend about <Money label="Weekly spending, not counting rent and bills" value={form.weeklySpending} error={errors.weeklySpending} onChange={(weeklySpending) => update({ weeklySpending })} /> a week,{" "}
        <span className="whitespace-nowrap">
          until <DatePick label="Semester end date" value={form.endDate} today={today} min={today} error={errors.endDate} onChange={(endDate) => update({ endDate })} after="." />
        </span>
        <Note error={errors.weeklySpending ?? errors.endDate} />
      </div>

      {incomes.slice(1).map((row, i) => (
        <Extra key={row.id} label={`extra income ${i + 1}`} onRemove={() => update({ incomes: incomes.filter((r) => r.id !== row.id) })}>
          {income(row, "I also get", `Extra income ${i + 1}`)}
        </Extra>
      ))}
      {form.bills.map((bill, i) => {
        const name = bill.name || `Bill ${i + 1}`;
        const change = (changes: Partial<MonthlyBill>) => setBill(bill.id, changes);
        return (
          <Extra key={bill.id} label={name} onRemove={() => update({ bills: form.bills.filter((b) => b.id !== bill.id) })}>
            I also pay <Money label={`${name} amount`} value={bill.amount} error={errors[bill.id]} onChange={(amount) => change({ amount })} /> for{" "}
            <input
              aria-label={`Bill ${i + 1} name`}
              placeholder="phone"
              maxLength={40}
              autoComplete="off"
              className={cn(BLANK, "h-9 max-w-[10rem] placeholder:text-slate/60")}
              style={{ width: `${Math.max(bill.name.length, 5) + 2}ch` }}
              value={bill.name}
              onChange={(e) => setBill(bill.id, { name: e.target.value })}
            />{" "}
            {dayOf(bill, name, change)}
            <Note error={errors[bill.id]} />
            {paidTick(bill, change)}
          </Extra>
        );
      })}
      {showCushion && (
        <Extra
          label="cushion"
          onRemove={() => {
            setCushionAdded(false);
            update({ buffer: "" });
          }}
        >
          Keep <Money label="Cushion to keep untouched" value={form.buffer} error={errors.buffer} onChange={(buffer) => update({ buffer })} /> untouched.
          <Note error={errors.buffer} />
        </Extra>
      )}

      {adding ? (
        <div className="flex items-center gap-2 pb-2 text-sm leading-normal">
          <AddChoice onClick={() => add({ bills: [...form.bills, { id: newId(), name: "", amount: "", day: 1 }] })}>Bill</AddChoice>
          <AddChoice onClick={() => add({ incomes: [...incomes, blankIncome(newId())] })}>Income</AddChoice>
          {!showCushion && (
            <AddChoice
              onClick={() => {
                setCushionAdded(true);
                setAdding(false);
              }}
            >
              Cushion
            </AddChoice>
          )}
          <button type="button" onClick={() => setAdding(false)} className="h-11 px-3 text-slate">
            Cancel
          </button>
        </div>
      ) : (
        <button type="button" onClick={() => setAdding(true)} className="block h-11 text-base font-medium leading-normal text-moss hover:underline">
          + Add another bill or income
        </button>
      )}
    </div>
  );
}

const BLANK = "rounded-none border-0 border-b-2 border-moss/60 bg-moss/5 px-1 font-medium text-moss";
const INVALID = "border-clay bg-clay/10 text-clay";

function Money({
  label,
  value,
  onChange,
  error,
  after,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  after?: string;
}) {
  return (
    <span className="whitespace-nowrap">
      $
      <input
        aria-label={label}
        aria-invalid={!!error}
        inputMode="decimal"
        autoComplete="off"
        maxLength={14}
        placeholder="0"
        className={cn(BLANK, "h-9 text-center placeholder:text-slate/60", error && INVALID)}
        style={{ width: `${Math.max(value.length, 3) + 1.5}ch` }}
        value={value}
        onFocus={(e) => e.target.select()}
        onChange={(e) => onChange(e.target.value)}
      />
      {after}
    </span>
  );
}

// Shows plain words, with the real control laid invisibly on top so taps,
// keyboards and screen readers get the native picker.
const OVERLAY = "absolute inset-0 h-full w-full cursor-pointer appearance-none text-base opacity-0";
const PICKER = "relative inline-block h-9 leading-[2.125rem] focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-moss";

function Choice({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  return (
    <span className={cn(BLANK, PICKER)}>
      <span aria-hidden>
        {options.find((option) => option.value === value)?.label} <span className="text-xs">▾</span>
      </span>
      <select aria-label={label} className={OVERLAY} value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </span>
  );
}

function DatePick({
  label,
  value,
  today,
  onChange,
  min,
  error,
  after,
}: {
  label: string;
  value: string;
  today: string;
  onChange: (value: string) => void;
  min: string;
  error?: string;
  after?: string;
}) {
  return (
    <span className="whitespace-nowrap">
      <span className={cn(BLANK, PICKER, error && INVALID)}>
        <span aria-hidden className={cn(!value && "font-normal text-slate")}>
          {value ? pickedDay(value, today) : "pick a date"}
        </span>
        <input
          type="date"
          aria-label={label}
          aria-invalid={!!error}
          className={OVERLAY}
          min={min}
          value={value}
          onClick={(e) => {
            try {
              e.currentTarget.showPicker();
            } catch {
              // Older browsers open their own picker or accept typing.
            }
          }}
          onChange={(e) => onChange(e.target.value)}
        />
      </span>
      {after}
    </span>
  );
}

function Tick({ checked, onChange, children }: { checked: boolean; onChange: (checked: boolean) => void; children: React.ReactNode }) {
  return (
    <label className="flex min-h-11 w-fit cursor-pointer items-center gap-2.5 text-base leading-normal text-slate">
      <input type="checkbox" className="h-5 w-5 accent-moss" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {children}
    </label>
  );
}

function Note({ error, note }: { error?: string; note?: string | null }) {
  const text = error ?? note;
  return text ? <span className="block pb-2 text-sm leading-normal text-clay">{text}</span> : null;
}

function Extra({ label, onRemove, children }: { label: string; onRemove: () => void; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-1 border-t border-line">
      <div className="min-w-0">{children}</div>
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Remove ${label}`}
        className="-mr-3 flex h-11 w-11 shrink-0 items-center justify-center text-slate hover:text-clay"
      >
        <X size={18} />
      </button>
    </div>
  );
}

function AddChoice({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="h-11 rounded-md border border-moss/50 px-3 font-medium text-moss hover:bg-moss/5">
      {children}
    </button>
  );
}

// --- The answer ---------------------------------------------------------

function Answer({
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
  const needed = cutNeeded(inputs); // 0 when current spending already works
  const maxCut = Math.ceil(inputs.weeklySpending / CUT_STEP) * CUT_STEP;
  const spending = Math.max(inputs.weeklySpending - cut, 0);
  const current = { ...inputs, weeklySpending: spending };
  const result = computeRunway(current);
  const answer = headline(result, inputs.endDate, today);
  const good = answer.tone === "good";
  const limit = limitNote(inputs);

  return (
    <>
      <section aria-label="Your answer" className={cn("rounded-lg px-4 py-3", good ? "bg-moss text-paper" : "bg-gold text-ink")}>
        {cut > 0 && <p className="text-sm">If you spend {formatCurrency(spending)} a week</p>}
        <p aria-live="polite" className="font-display text-2xl font-semibold leading-tight">
          {answer.text}
        </p>
        <dl className="mt-2 space-y-0.5">
          <Fact name="Safe to spend">{safeText(result.safeToSpendPerWeek)}</Fact>
          {limit && (
            <div className="text-sm">
              <dt className="sr-only">Why</dt>
              <dd>{limit}</dd>
            </div>
          )}
          <Fact name="Tightest day">{tightestText(result.lowestBalance, result.lowestBalanceDate)}</Fact>
        </dl>
        <Sparkline inputs={current} label={`Money over time. Tightest day: ${tightestText(result.lowestBalance, result.lowestBalanceDate)}.`} />
      </section>

      {needed !== 0 && maxCut > 0 && (
        <div className="mt-3">
          <label htmlFor="cut" className="font-medium">
            Spend {formatCurrency(Math.min(cut, inputs.weeklySpending))} less a week
          </label>
          <input
            id="cut"
            type="range"
            min={0}
            max={maxCut}
            step={CUT_STEP}
            value={cut}
            onChange={(e) => setCut(Number(e.target.value))}
            className="block h-11 w-full accent-moss"
          />
          {needed === null ? (
            <p className="text-sm text-slate">Spending less won&apos;t be enough on its own. You&apos;d need more income or lower bills.</p>
          ) : (
            <div className="flex min-h-11 items-center justify-between gap-3 text-sm">
              <p className="text-slate">{formatCurrency(Math.min(needed, inputs.weeklySpending))} less a week and your money lasts.</p>
              {cut !== needed && (
                <button type="button" onClick={() => setCut(needed)} className="-mr-3 h-11 shrink-0 px-3 font-medium text-moss">
                  Try it
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </>
  );
}

function Fact({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="inline">{name}: </dt>
      <dd className="inline font-semibold">{children}</dd>
    </div>
  );
}

function Sparkline({ inputs, label }: { inputs: RunwayInputs; label: string }) {
  const { points, zeroY, low } = sparkline(balanceSeries(inputs));
  return (
    <div className="mt-3">
      <div role="img" aria-label={label} className="relative mx-1.5 h-12">
        <svg aria-hidden viewBox="0 0 100 100" preserveAspectRatio="none" className="h-full w-full overflow-visible">
          <line x1="0" x2="100" y1={zeroY} y2={zeroY} stroke="currentColor" strokeOpacity="0.5" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
          <polyline points={points} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        </svg>
        <span
          className="absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-current bg-white"
          style={{ left: `${low.x}%`, top: `${low.y}%` }}
        />
      </div>
      <div aria-hidden className="mt-1.5 flex justify-between text-xs">
        <span>Today</span>
        <span>{formatDay(inputs.endDate)}</span>
      </div>
    </div>
  );
}
