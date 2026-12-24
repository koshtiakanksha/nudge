/** Optional limits for each category, and the bills that are the same every time. */
import { activeCategories, isAutomatic, isBudget, usualMonth } from "./categories";
import { addDays } from "../runway";
import { monthEnd, monthStart, mondayOf, shortDay } from "./dates";
import { monthOf, typedFor } from "./history";
import { add, exactMoney } from "./money";
import type { Category, LogItem, NudgeState } from "./state";

/** Spending categories that can have a limit. Without one, they're only tracked. */
export const budgetable = (state: NudgeState) => state.categories.filter(isBudget);

const limited = (state: NudgeState) => budgetable(state).filter((c) => c.amount > 0);

/** With any limit set, the limits are the budget. Without one, there can still be a single total. */
export const hasLimits = (state: NudgeState) => limited(state).length > 0;

/** Payments that repeat. Their categories' limits don't include them, or rent could use up a week of Other. */
const bills = (state: NudgeState) => activeCategories(state).filter((c) => c.type === "spending" && isAutomatic(c) && c.per !== "once") as (Category & { next: string })[];

const isWeekly = (category: Category) => category.per === "week";
const total = (items: LogItem[]) => add(...items.map((l) => l.amount));

/** Everyday spending in a category between two days, both included. */
const usedIn = (state: NudgeState, id: string, from: string, to: string) =>
  total(state.log.filter((l) => l.category === id && (l.kind === undefined || l.kind === "match") && l.date >= from && l.date <= to));

/** The month so far, with any whole-month total. A total has no days, so it can't be put in a week. */
const usedThisMonth = (state: NudgeState, id: string, today: string) => add(usedIn(state, id, monthStart(today), today), typedFor(state, monthOf(today), id));

/** This month's payments of a bill. One that was renamed still counts if it's the only bill in its category. */
function paidThisMonth(state: NudgeState, bill: Category, today: string): LogItem[] {
  const into = bill.into ?? bill.id;
  const paid = state.log.filter((l) => l.kind === "bill" && l.category === into && l.date >= monthStart(today) && l.date <= today);
  const named = paid.filter((l) => l.text === bill.name);
  const alone = bills(state).filter((b) => (b.into ?? b.id) === into).length === 1;
  return named.length > 0 || !alone ? named : paid;
}

export interface BudgetRow {
  id: string;
  name: string;
  /** "$42 of $60 / week" */
  amount: string;
  /** "$18 left · resets Monday" */
  note: string;
  used: number;
  of: number;
  look: "under" | "over" | "paid" | "due";
}

function limitRow(state: NudgeState, category: Category, today: string): BudgetRow {
  const weekly = isWeekly(category);
  const used = weekly ? usedIn(state, category.id, mondayOf(today), today) : usedThisMonth(state, category.id, today);
  const left = add(category.amount, -used);
  const period = weekly ? "week" : "month";
  return {
    id: category.id,
    name: category.name,
    amount: `${exactMoney(used)} of ${exactMoney(category.amount)} / ${period}`,
    note: left < 0 ? `${exactMoney(-left)} over this ${period}` : `${exactMoney(left)} left · resets ${weekly ? "Monday" : shortDay(addDays(monthEnd(today), 1))}`,
    used,
    of: category.amount,
    look: left < 0 ? "over" : "under",
  };
}

const PERIOD = { week: "week", biweekly: "2 weeks", month: "month", once: "" } as const;

function billRow(state: NudgeState, bill: Category & { next: string }, today: string): BudgetRow {
  const last = paidThisMonth(state, bill, today).sort((a, b) => a.date.localeCompare(b.date)).at(-1);
  const again = bill.next <= monthEnd(today) ? ` · next ${shortDay(bill.next)}` : "";
  return {
    id: bill.id,
    name: bill.name,
    amount: `${exactMoney(last?.amount ?? bill.amount)} / ${PERIOD[bill.per]}`,
    note: last ? `Paid ${shortDay(last.date)}${again}` : `Due ${shortDay(bill.next)}`,
    used: last ? 1 : 0,
    of: 1,
    look: last ? "paid" : "due",
  };
}

export interface Budgets {
  rows: BudgetRow[];
  /** The whole month so far, bills included. */
  used: number;
  /** Weekly limits count as a month's worth: 52 weeks over 12 months. */
  of: number;
  /** A whole-month total is in the sum above, but not in its weekly bar. */
  typedWeekly: boolean;
}

/** Null when no category has a limit. */
export function budgets(state: NudgeState, today: string): Budgets | null {
  if (!hasLimits(state)) return null;
  const limits = limited(state);
  const fixed = bills(state);
  return {
    rows: [...limits.map((c) => limitRow(state, c, today)), ...fixed.map((b) => billRow(state, b, today))],
    used: add(...limits.map((c) => usedThisMonth(state, c.id, today)), ...fixed.map((b) => total(paidThisMonth(state, b, today)))),
    of: usualMonth(state).spent,
    typedWeekly: limits.some((c) => isWeekly(c) && typedFor(state, monthOf(today), c.id) > 0),
  };
}

/** Bills that are paid out of a category, for saying that its limit leaves them out. */
export const billsIn = (state: NudgeState, id: string) => bills(state).filter((b) => b.into === id);
