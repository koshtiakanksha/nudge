/** Repeating income and bills, and what's still to come. */
import { addDays, expandRepeatingEvents } from "../runway";
import { earlier, later } from "./dates";
import { add } from "./money";
import type { Frequency, Goal, NudgeState, PlannedItem, RepeatingItem } from "./state";

/** Positive amounts are money in, negative are money out. */
export interface UpcomingEvent {
  date: string;
  amount: number;
  name: string;
  kind: "income" | "bill" | "goal" | "plan";
}

const MAX_DAYS = 731;
const KEEP_PAYDAYS = 30;

export function makeRepeating(id: string, name: string, amount: number, frequency: Frequency, next: string): RepeatingItem {
  return { id, name, amount, frequency, next, ...(frequency === "monthly" ? { dayOfMonth: Number(next.slice(8)) } : {}) };
}

function datesOf(item: RepeatingItem, from: string, to: string): string[] {
  if (to < from) return [];
  const event = { amount: item.amount, frequency: item.frequency, firstDate: item.next, dayOfMonth: item.dayOfMonth };
  return expandRepeatingEvents([event], from, to).map((e) => e.date);
}

/** The first time it happens after a given day. */
export function nextAfter(item: RepeatingItem, day: string): string {
  const from = later(addDays(day, 1), item.next);
  return datesOf(item, from, addDays(from, 31))[0];
}

export interface Filled {
  name: string;
  amount: number;
  date: string;
}

/** Moves income and bills dated up to today into the balance. Running it again does nothing. */
export function catchUp(state: NudgeState, today: string): { state: NudgeState; filled: Filled[] } {
  const filled: Filled[] = [];
  const paydays = [...state.paydays];
  const settle = (items: RepeatingItem[], sign: 1 | -1) =>
    items.map((item) => {
      if (item.next > today) return item;
      for (const date of datesOf(item, item.next, today)) {
        filled.push({ name: item.name, amount: sign * item.amount, date });
        if (sign === 1) paydays.push(date);
      }
      return { ...item, next: nextAfter(item, today) };
    });
  const incomes = settle(state.incomes, 1);
  const bills = settle(state.bills, -1);
  if (filled.length === 0) return { state, filled };
  const balance = add(state.balance, ...filled.map((f) => f.amount));
  return { state: { ...state, incomes, bills, balance, paydays: paydays.sort().slice(-KEEP_PAYDAYS) }, filled };
}

/** The last day to plan for: two years ahead at most. */
export const planEnd = (state: NudgeState, today: string) => earlier(state.end, addDays(today, MAX_DAYS));

/** Goals and Coming up items whose date has come, waiting for "Did this happen?". */
export function awaitingAnswer(state: NudgeState, today: string): { goals: Goal[]; plans: PlannedItem[] } {
  return { goals: state.goals.filter((g) => g.date <= today), plans: state.plans.filter((p) => p.date <= today) };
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
  for (const item of state.bills) {
    for (const date of datesOf(item, tomorrow, end)) events.push({ date, amount: -item.amount, name: item.name, kind: "bill" });
  }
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
