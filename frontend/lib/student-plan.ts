/** Turns what a student typed into runway inputs, and the result into words. */
import {
  addDays,
  computeRunway,
  expandRepeatingEvents,
  toDayNumber,
  type CashEvent,
  type RunwayInputs,
  type RunwayResult,
} from "./runway";

export type IncomeFrequency = "once" | "weekly" | "biweekly" | "monthly";

export interface IncomeRow {
  id: string;
  amount: string;
  frequency: IncomeFrequency;
  nextDate: string;
}

export interface MonthlyBill {
  amount: string;
  day: number;
  /** Set when a bill due today was ticked as already paid. Only counts on that date. */
  paidOn?: string;
}

export interface BillRow extends MonthlyBill {
  id: string;
  name: string;
}

export interface StudentForm {
  moneyNow: string;
  /** When moneyNow was last typed or confirmed, so we can say it may be out of date. */
  moneyNowOn: string;
  incomes: IncomeRow[];
  rent: MonthlyBill;
  bills: BillRow[];
  weeklySpending: string;
  endDate: string;
  buffer: string;
}

export const STORAGE_KEY = "nudge.student-plan.v1";
export const CUT_STEP = 5;
const MAX_DAYS = 731;
const AMOUNT_ERROR = "Enter an amount like 120 or 120.50";

// --- Dates --------------------------------------------------------------

/** Today on the student's own calendar. */
export function localToday(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** The next of May 15, Aug 15 or Dec 15. */
export function defaultEndDate(today: string): string {
  const year = Number(today.slice(0, 4));
  const options = [`${year}-05-15`, `${year}-08-15`, `${year}-12-15`, `${year + 1}-05-15`];
  return options.find((date) => date > today)!;
}

export function formatDay(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", month: "long", day: "numeric" });
}

function isDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  try {
    return addDays(value, 0) === value;
  } catch {
    return false;
  }
}

// --- Money --------------------------------------------------------------

/** Reads "$1,200.50". Returns null for blank or unreadable text. */
export function parseMoney(text: string, allowNegative = false): number | null {
  const cleaned = text.replace(/[$,\s]/g, "");
  if (!/^-?(\d{1,9}(\.\d{0,2})?|\.\d{1,2})$/.test(cleaned)) return null;
  const value = Number(cleaned);
  return value < 0 && !allowNegative ? null : value;
}

function wholeDollars(amount: number): string {
  return `$${amount.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
}

// --- Form to inputs -----------------------------------------------------

export function emptyForm(today: string): StudentForm {
  return {
    moneyNow: "",
    moneyNowOn: today,
    incomes: [],
    rent: { amount: "", day: 1 },
    bills: [],
    weeklySpending: "",
    endDate: defaultEndDate(today),
    buffer: "",
  };
}

export type Plan = { errors: Record<string, string> } & ({ ready: true; inputs: RunwayInputs } | { ready: false });

function incomeDates(row: IncomeRow, amount: number, today: string, endDate: string): CashEvent[] {
  // Money that arrived today or earlier should already be in the balance.
  const tomorrow = addDays(today, 1);
  if (!isDate(row.nextDate) || tomorrow > endDate) return [];
  if (row.frequency === "once") {
    return row.nextDate >= tomorrow && row.nextDate <= endDate ? [{ date: row.nextDate, amount }] : [];
  }
  const repeat =
    row.frequency === "monthly"
      ? { amount, frequency: row.frequency, firstDate: row.nextDate, dayOfMonth: Number(row.nextDate.slice(8)) }
      : { amount, frequency: row.frequency, firstDate: row.nextDate };
  return expandRepeatingEvents([repeat], tomorrow, endDate);
}

export function isDueToday(bill: MonthlyBill, today: string): boolean {
  return expandRepeatingEvents([{ amount: 0, frequency: "monthly", dayOfMonth: bill.day }], today, today).length > 0;
}

/** Errors are keyed by field: moneyNow, weeklySpending, buffer, endDate, rent, or a row's id. */
export function buildPlan(form: StudentForm, today: string): Plan {
  const errors: Record<string, string> = {};
  const read = (key: string, text: string, allowNegative = false): number => {
    if (text.trim() === "") return 0;
    const value = parseMoney(text, allowNegative);
    if (value === null) errors[key] = AMOUNT_ERROR;
    return value ?? 0;
  };

  const moneyNow = read("moneyNow", form.moneyNow, true);
  const weeklySpending = read("weeklySpending", form.weeklySpending);
  const buffer = read("buffer", form.buffer);
  const rent = { ...form.rent, value: read("rent", form.rent.amount) };
  const bills = form.bills.map((bill) => ({ ...bill, value: read(bill.id, bill.amount) }));
  const incomes = form.incomes.map((row) => ({ row, value: read(row.id, row.amount) }));

  if (!isDate(form.endDate)) errors.endDate = "Choose a date";
  else if (form.endDate < today) errors.endDate = "Choose today or later";
  else if (toDayNumber(form.endDate) - toDayNumber(today) > MAX_DAYS) errors.endDate = "Choose a date within two years";

  const missing = form.moneyNow.trim() === "" || form.weeklySpending.trim() === "";
  if (missing || Object.keys(errors).length > 0) return { ready: false, errors };

  return {
    ready: true,
    errors,
    inputs: {
      startDate: today,
      endDate: form.endDate,
      moneyNow,
      weeklySpending,
      buffer,
      incomeEvents: incomes.flatMap(({ row, value }) => incomeDates(row, value, today, form.endDate)),
      bills: [rent, ...bills].flatMap((bill) =>
        expandRepeatingEvents(
          [{ amount: bill.value, frequency: "monthly", dayOfMonth: bill.day }],
          today,
          form.endDate
        ).filter((event) => bill.value > 0 && !(event.date === today && bill.paidOn === today))
      ),
    },
  };
}

/** Why an income row isn't being counted, or null if it is (or is still blank). */
export function incomeNote(row: IncomeRow, form: StudentForm, today: string): string | null {
  const amount = parseMoney(row.amount);
  if (!amount || !isDate(form.endDate) || form.endDate < today) return null;
  if (!isDate(row.nextDate)) return "Add a date so this income is counted.";
  if (incomeDates(row, amount, today, form.endDate).length > 0) return null;
  return row.nextDate > form.endDate || row.frequency !== "once"
    ? "Not counted: it arrives after your end date."
    : "Not counted: money from today or earlier should already be in your account.";
}

// --- Result to words ----------------------------------------------------

export interface Headline {
  tone: "good" | "bad";
  text: string;
}

function duration(days: number): string {
  if (days < 14) return days === 1 ? "1 day" : `${days} days`;
  return `${Math.round(days / 7)} weeks`;
}

export function headline(result: RunwayResult, endDate: string, today: string): Headline {
  if (result.runOutDate === null) {
    const spare = Math.floor(result.surplus ?? 0);
    return {
      tone: "good",
      text: spare > 0 ? `You'll finish with ${wholeDollars(spare)} to spare.` : "You'll just make it, with nothing to spare.",
    };
  }

  if (result.endingBalance >= 0) {
    // Later income covers it, so "weeks short" would be wrong.
    const when = result.lowestBalanceDate === today ? "today" : `on ${formatDay(result.lowestBalanceDate)}`;
    return {
      tone: "bad",
      text: `You'll be ${wholeDollars(Math.ceil(-result.lowestBalance))} short ${when}, before more money comes in.`,
    };
  }

  const lastCovered = addDays(result.runOutDate, -1);
  const short = duration(toDayNumber(endDate) - toDayNumber(lastCovered));
  return {
    tone: "bad",
    text:
      result.runOutDate === today
        ? `Your money runs out today, ${short} short.`
        : `Your money lasts until ${formatDay(lastCovered)}, ${short} short.`,
  };
}

/** Smallest weekly cut, in $5 steps, that makes the money last. Null if even spending $0 isn't enough. */
export function cutNeeded(inputs: RunwayInputs): number | null {
  const lasts = (weeklySpending: number) => computeRunway({ ...inputs, weeklySpending }).runOutDate === null;
  if (lasts(inputs.weeklySpending)) return 0;
  if (!lasts(0)) return null;
  const { safeToSpendPerWeek } = computeRunway({ ...inputs, buffer: 0 });
  return Math.ceil((inputs.weeklySpending - safeToSpendPerWeek) / CUT_STEP) * CUT_STEP;
}

// --- Saving in this browser ---------------------------------------------

type Store = Pick<Storage, "getItem" | "setItem">;

/** False if the browser won't let us save (private mode, storage blocked or full). */
export function saveForm(store: Store, form: StudentForm): boolean {
  try {
    store.setItem(STORAGE_KEY, JSON.stringify(form));
    return true;
  } catch {
    return false;
  }
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const text = (value: unknown) => (typeof value === "string" ? value : "");
const rows = (value: unknown) => (Array.isArray(value) ? value.filter(isObject) : []);
const FREQUENCIES: IncomeFrequency[] = ["once", "weekly", "biweekly", "monthly"];

function readBill(value: unknown): MonthlyBill {
  const bill = isObject(value) ? value : {};
  const day = Number(bill.day);
  return {
    amount: text(bill.amount),
    day: Number.isInteger(day) && day >= 1 && day <= 31 ? day : 1,
    ...(isDate(bill.paidOn) ? { paidOn: bill.paidOn } : {}),
  };
}

/** The saved form, or null if there isn't a readable one. */
export function loadForm(store: Store, today: string): StudentForm | null {
  try {
    const saved: unknown = JSON.parse(store.getItem(STORAGE_KEY) ?? "null");
    if (!isObject(saved)) return null;
    return {
      moneyNow: text(saved.moneyNow),
      moneyNowOn: isDate(saved.moneyNowOn) ? saved.moneyNowOn : today,
      incomes: rows(saved.incomes).map((row, i) => ({
        id: text(row.id) || `income-${i}`,
        amount: text(row.amount),
        frequency: FREQUENCIES.find((f) => f === row.frequency) ?? "once",
        nextDate: text(row.nextDate),
      })),
      rent: readBill(saved.rent),
      bills: rows(saved.bills).map((row, i) => ({ ...readBill(row), id: text(row.id) || `bill-${i}`, name: text(row.name) })),
      weeklySpending: text(saved.weeklySpending),
      endDate: isDate(saved.endDate) && saved.endDate >= today ? saved.endDate : defaultEndDate(today),
      buffer: text(saved.buffer),
    };
  } catch {
    return null;
  }
}
