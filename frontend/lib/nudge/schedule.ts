/** Income and categories that repeat, and what's still to come. */
import { addDays, expandRepeatingEvents } from "../runway";
import { activeCategories, activeIncomes, isAutomatic, isPutAside } from "./categories";
import { earlier, isDate, later, mondayOf, monthEnd, monthStart, sundayOf, twoWeeksOf } from "./dates";
import { add } from "./money";
import { investEvents } from "./invest";
import { newId, OTHER, type Category, type Frequency, type Goal, type LogItem, type NudgeState, type Per, type RepeatingItem } from "./state";

/** Positive amounts are money in, negative are money out. */
export interface UpcomingEvent {
  date: string;
  amount: number;
  name: string;
  kind: "income" | "bill" | "saving" | "goal";
}

const MAX_DAYS = 731;
const KEEP_PAYDAYS = 30;

export function makeRepeating(id: string, name: string, amount: number, frequency: Frequency, next: string): RepeatingItem {
  return { id, name, amount, frequency, next, ...(frequency === "monthly" ? { dayOfMonth: Number(next.slice(8)) } : {}) };
}

/** Changes part of a repeating item. The same date keeps its day, so the 31st stays the 31st after February. */
export function changeRepeating(item: RepeatingItem, changes: Partial<RepeatingItem>): RepeatingItem {
  const next = { ...item, ...changes };
  const made = { ...makeRepeating(next.id, next.name, next.amount, next.frequency, next.next) };
  const sameDay = item.dayOfMonth !== undefined && next.next === item.next && next.frequency === "monthly";
  return sameDay ? { ...made, dayOfMonth: item.dayOfMonth } : made;
}

/** A payday has to be after today: one that's here would be added while its amount is still being typed. */
export const paydayProblem = (date: string, today: string): string | null =>
  !isDate(date) || date <= today ? "Pick a date after today." : date > addDays(today, MAX_DAYS) ? "Pick a date within two years." : null;

/** A category that pays itself. */
export function makeBill(id: string, name: string, amount: number, per: Per, next: string, type: Category["type"] = "spending"): Category {
  return { id, name, amount, per, type, next, ...(per === "month" ? { dayOfMonth: Number(next.slice(8)) } : {}) };
}

type Repeats = Pick<RepeatingItem, "amount" | "next" | "dayOfMonth"> & ({ frequency: Frequency } | { per: Per });
const FREQUENCY: Record<Per, Frequency> = { once: "once", week: "weekly", biweekly: "biweekly", month: "monthly" };

function datesOf(item: Repeats, from: string, to: string): string[] {
  if (to < from) return [];
  const frequency = "per" in item ? FREQUENCY[item.per] : item.frequency;
  if (frequency === "once") return item.next >= from && item.next <= to ? [item.next] : [];
  const event = { amount: item.amount, frequency, firstDate: item.next, dayOfMonth: item.dayOfMonth };
  return expandRepeatingEvents([event], from, to).map((e) => e.date);
}

/** The first time it happens after a given day. Not for one-time items. */
export function nextAfter(item: Repeats, day: string): string {
  const from = later(addDays(day, 1), item.next);
  return datesOf(item, from, addDays(from, 31))[0];
}

export interface Filled {
  name: string;
  amount: number;
  date: string;
}

/** Off the list, but kept for History. */
export function finished({ next: _next, dayOfMonth: _day, ...category }: Category): Category {
  return { ...category, removed: true };
}

const dated = (state: NudgeState) => activeCategories(state).filter(isAutomatic) as (Category & { next: string })[];

/**
 * Moves income and due categories dated up to today into the balance. Each
 * one is logged, so its real amount can be put in later. One-time ones then
 * leave the list. Running it again
 * does nothing.
 */
export function catchUp(state: NudgeState, today: string): { state: NudgeState; filled: Filled[] } {
  const filled: Filled[] = [];
  const paydays = [...state.paydays];
  const landed: LogItem[] = [];
  const incomes = state.incomes.map((item) => {
    if (item.removed || item.next > today) return item;
    for (const date of datesOf(item, item.next, today)) {
      filled.push({ name: item.name, amount: item.amount, date });
      landed.push({ id: newId(), date, text: item.name, amount: -item.amount, category: OTHER, kind: "income", source: item.id });
      if (item.frequency !== "once") paydays.push(date);
    }
    return item.frequency === "once" ? { ...item, removed: true as const } : { ...item, next: nextAfter(item, today) };
  });
  const due = new Map<string, Category>();
  for (const item of dated(state)) {
    if (item.next > today) continue;
    for (const date of datesOf(item, item.next, today)) {
      filled.push({ name: item.name, amount: -item.amount, date });
      landed.push({ id: newId(), date, text: item.name, amount: item.amount, category: item.into ?? item.id, kind: "bill" });
    }
    due.set(item.id, item.per === "once" ? finished(item) : { ...item, next: nextAfter(item, today) });
  }
  if (filled.length === 0) return { state, filled };
  // Something that started repeating before setup is already in the balance.
  const counted = filled.filter((f) => !state.startedOn || f.date >= state.startedOn);
  return {
    state: {
      ...state,
      incomes,
      categories: state.categories.map((c) => due.get(c.id) ?? c).filter((c) => !(c.into && c.removed)), // its category stays
      log: [...state.log, ...landed],
      balance: add(state.balance, ...counted.map((f) => f.amount)),
      paydays: paydays.sort().slice(-KEEP_PAYDAYS),
    },
    filled,
  };
}

/** The last day to plan for: two years ahead at most. */
export const planEnd = (state: NudgeState, today: string) => earlier(state.end, addDays(today, MAX_DAYS));

/** Goals whose date has come, waiting for "Did this happen?". */
export const awaitingAnswer = (state: NudgeState, today: string): Goal[] => state.goals.filter((g) => g.date <= today);

/** Paid into a category between two days, both included. */
export const paidInto = (state: NudgeState, id: string, from: string, to: string) =>
  add(...state.log.filter((l) => l.category === id && l.kind !== "planned" && l.kind !== "income" && l.date >= from && l.date <= to).map((l) => l.amount));

/**
 * Savings (and in older data, investments) without a due date are set aside by the end of each week or month, less
 * what's already been put in, so it doesn't look free to spend.
 */
function savingToCome(state: NudgeState, today: string, end: string): UpcomingEvent[] {
  const events: UpcomingEvent[] = [];
  for (const item of activeCategories(state)) {
    if (!isPutAside(item) || isAutomatic(item) || (item.type === "investing" && state.investGoals)) continue;
    const twoWeeks = (day: string) => twoWeeksOf(day, state.startedOn);
    const [start, last] = item.per === "month" ? [monthStart, monthEnd] : item.per === "biweekly" ? [twoWeeks, (day: string) => addDays(twoWeeks(day), 13)] : [mondayOf, sundayOf];
    const typed = item.per === "month" ? state.history.find((past) => past.month === today.slice(0, 7))?.totals[item.id] ?? 0 : 0;
    let left = Math.max(0, add(item.amount, -typed, -paidInto(state, item.id, start(today), today)));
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
 * A goal that's waiting for an answer is held from today, so the money doesn't
 * look free.
 */
export function upcoming(state: NudgeState, today: string): UpcomingEvent[] {
  const end = planEnd(state, today);
  const events: UpcomingEvent[] = [];
  const tomorrow = addDays(today, 1);
  for (const item of activeIncomes(state)) {
    for (const date of datesOf(item, tomorrow, end)) events.push({ date, amount: item.amount, name: item.name, kind: "income" });
  }
  for (const item of dated(state)) {
    for (const date of datesOf(item, tomorrow, end)) events.push({ date, amount: -item.amount, name: item.name, kind: isPutAside(item) ? "saving" : "bill" });
  }
  events.push(...savingToCome(state, today, end));
  events.push(...investEvents(state, today, end, dated(state).filter((c) => c.type === "investing").flatMap((c) => datesOf(c, tomorrow, end).map((date) => ({ date, amount: c.amount })))));
  for (const goal of state.goals) {
    events.push({ date: later(goal.date, today), amount: -goal.amount, name: goal.name, kind: "goal" });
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
