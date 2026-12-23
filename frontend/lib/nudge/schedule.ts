/** Income and categories that repeat, and what's still to come. */
import { addDays, expandRepeatingEvents } from "../runway";
import { activeCategories, isAutomatic } from "./categories";
import { earlier, later, mondayOf, monthEnd, monthStart, sundayOf } from "./dates";
import { add } from "./money";
import { newId, type Category, type Frequency, type Goal, type LogItem, type NudgeState, type Per, type PlannedItem, type RepeatingItem } from "./state";

/** Positive amounts are money in, negative are money out. */
export interface UpcomingEvent {
  date: string;
  amount: number;
  name: string;
  kind: "income" | "bill" | "saving" | "goal" | "plan";
}

const MAX_DAYS = 731;
const KEEP_PAYDAYS = 30;

export function makeRepeating(id: string, name: string, amount: number, frequency: Frequency, next: string): RepeatingItem {
  return { id, name, amount, frequency, next, ...(frequency === "monthly" ? { dayOfMonth: Number(next.slice(8)) } : {}) };
}

/** A category that pays itself. */
export function makeBill(id: string, name: string, amount: number, per: Per, next: string, type: Category["type"] = "spending"): Category {
  return { id, name, amount, per, type, next, ...(per === "month" ? { dayOfMonth: Number(next.slice(8)) } : {}) };
}

type Repeats = Pick<RepeatingItem, "amount" | "next" | "dayOfMonth"> & ({ frequency: Frequency } | { per: Per });
const FREQUENCY: Record<Per, Frequency> = { week: "weekly", biweekly: "biweekly", month: "monthly" };

function datesOf(item: Repeats, from: string, to: string): string[] {
  if (to < from) return [];
  const frequency = "per" in item ? FREQUENCY[item.per] : item.frequency;
  const event = { amount: item.amount, frequency, firstDate: item.next, dayOfMonth: item.dayOfMonth };
  return expandRepeatingEvents([event], from, to).map((e) => e.date);
}

/** The first time it happens after a given day. */
export function nextAfter(item: Repeats, day: string): string {
  const from = later(addDays(day, 1), item.next);
  return datesOf(item, from, addDays(from, 31))[0];
}

export interface Filled {
  name: string;
  amount: number;
  date: string;
}

const dated = (state: NudgeState) => activeCategories(state).filter(isAutomatic) as (Category & { next: string })[];

/**
 * Moves income and due categories dated up to today into the balance. Each
 * payment is logged, so its real amount can be put in later. Running it again
 * does nothing.
 */
export function catchUp(state: NudgeState, today: string): { state: NudgeState; filled: Filled[] } {
  const filled: Filled[] = [];
  const paydays = [...state.paydays];
  const incomes = state.incomes.map((item) => {
    if (item.next > today) return item;
    for (const date of datesOf(item, item.next, today)) {
      filled.push({ name: item.name, amount: item.amount, date });
      paydays.push(date);
    }
    return { ...item, next: nextAfter(item, today) };
  });
  const paid: LogItem[] = [];
  const due = new Map<string, string>();
  for (const item of dated(state)) {
    if (item.next > today) continue;
    for (const date of datesOf(item, item.next, today)) {
      filled.push({ name: item.name, amount: -item.amount, date });
      paid.push({ id: newId(), date, text: item.name, amount: item.amount, category: item.id, kind: "bill" });
    }
    due.set(item.id, nextAfter(item, today));
  }
  if (filled.length === 0) return { state, filled };
  return {
    state: {
      ...state,
      incomes,
      categories: state.categories.map((c) => (due.has(c.id) ? { ...c, next: due.get(c.id) } : c)),
      log: [...state.log, ...paid],
      balance: add(state.balance, ...filled.map((f) => f.amount)),
      paydays: paydays.sort().slice(-KEEP_PAYDAYS),
    },
    filled,
  };
}

/** The last day to plan for: two years ahead at most. */
export const planEnd = (state: NudgeState, today: string) => earlier(state.end, addDays(today, MAX_DAYS));

/** Goals and Coming up items whose date has come, waiting for "Did this happen?". */
export function awaitingAnswer(state: NudgeState, today: string): { goals: Goal[]; plans: PlannedItem[] } {
  return { goals: state.goals.filter((g) => g.date <= today), plans: state.plans.filter((p) => p.date <= today) };
}

/** Paid into a category between two days, both included. */
export const paidInto = (state: NudgeState, id: string, from: string, to: string) =>
  add(...state.log.filter((l) => l.category === id && l.kind !== "planned" && l.kind !== "income" && l.date >= from && l.date <= to).map((l) => l.amount));

/**
 * Saving without a due date is set aside by the end of each week or month, less
 * what's already been put in, so it doesn't look free to spend.
 */
function savingToCome(state: NudgeState, today: string, end: string): UpcomingEvent[] {
  const events: UpcomingEvent[] = [];
  for (const item of activeCategories(state)) {
    if (item.type !== "saving" || isAutomatic(item)) continue;
    const [start, last] = item.per === "month" ? [monthStart, monthEnd] : [mondayOf, sundayOf];
    let left = Math.max(0, add(item.amount, -paidInto(state, item.id, start(today), today)));
    for (let date = last(today); date <= end; date = last(addDays(date, 1))) {
      if (left > 0) events.push({ date, amount: -left, name: item.name, kind: "saving" });
      left = item.amount;
    }
  }
  return events;
}

/**
 * Everything from today to the end of the plan, in date order. Call catchUp first.
 *
 * Spending that's waiting for an answer is held from today, so the money
 * doesn't look free. Income that's waiting isn't counted until confirmed.
 */
export function upcoming(state: NudgeState, today: string): UpcomingEvent[] {
  const end = planEnd(state, today);
  const events: UpcomingEvent[] = [];
  const tomorrow = addDays(today, 1);
  for (const item of state.incomes) {
    for (const date of datesOf(item, tomorrow, end)) events.push({ date, amount: item.amount, name: item.name, kind: "income" });
  }
  for (const item of dated(state)) {
    for (const date of datesOf(item, tomorrow, end)) events.push({ date, amount: -item.amount, name: item.name, kind: item.type === "saving" ? "saving" : "bill" });
  }
  events.push(...savingToCome(state, today, end));
  for (const goal of state.goals) {
    events.push({ date: later(goal.date, today), amount: -goal.amount, name: goal.name, kind: "goal" });
  }
  for (const plan of state.plans) {
    if (plan.direction === "out") events.push({ date: later(plan.date, today), amount: -plan.amount, name: plan.name, kind: "plan" });
    else if (plan.date > today) events.push({ date: plan.date, amount: plan.amount, name: plan.name, kind: "plan" });
  }
  return events.filter((e) => e.date <= end).sort((a, b) => a.date.localeCompare(b.date));
}

/** Net cents for each day from `from` to `to`. */
export function netByDay(events: UpcomingEvent[], from: string, to: string): number[] {
  const days = expandDays(from, to);
  const index = new Map(days.map((day, i) => [day, i]));
  const net = days.map(() => 0);
  for (const event of events) {
    const i = index.get(event.date);
    if (i !== undefined) net[i] += Math.round(event.amount * 100);
  }
  return net;
}

export function expandDays(from: string, to: string): string[] {
  const days: string[] = [];
  for (let day = from; day <= to; day = addDays(day, 1)) days.push(day);
  return days;
}
