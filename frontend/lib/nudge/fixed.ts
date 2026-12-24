/** Which costs are fixed, like rent. Worked out each time from what's there, so nobody has to say. Nothing ever suggests cutting these. */
import { addDays, expandRepeatingEvents } from "../runway";
import { activeCategories, isAutomatic, loggable, perMonth } from "./categories";
import { daysBetween, later } from "./dates";
import { actualPerWeek } from "./forecast";
import { add } from "./money";
import { planEnd, type UpcomingEvent } from "./schedule";
import { OTHER, type Category, type LogItem, type NudgeState } from "./state";
import { squash } from "./stores";

const NAMES = /\b(rent|mortgage|housing|electric(ity)?|utilit(y|ies)|(water|gas|power|energy) bill|phones?|internet|wi-?fi|insurance|tuition|loans?|subscriptions?)\b/i;
/** For one purchase it has to be all it's about: "phone bill", but not "phone case". */
const BILLS = /\b(rent|mortgage|electricity|utilities|internet|wi-?fi|insurance|tuition|loan|subscription)( (bill|payment|plan|fee))?$|^((cell|mobile) )?phone$|\b(phone|electric|water|gas|power|energy) (bill|plan)$/i;
/** Comes once a term or so, so one payment doesn't mean another next month. */
const NOT_MONTHLY = /tuition/i;

const LOOK_BACK = 100;
const MONTH = { min: 26, max: 35 };
const MOST = 0.8; // of what a category costs

const similar = (a: number, b: number) => Math.abs(a - b) <= Math.max(1, Math.max(a, b) * 0.1);
const typed = (l: LogItem) => l.kind === undefined && l.amount > 0;

/** About the same amount around the same day each month, and hardly anything else. */
function looksMonthly(state: NudgeState, id: string, today: string): boolean {
  const items = state.log.filter((l) => typed(l) && l.category === id && l.date > addDays(today, -LOOK_BACK) && l.date <= today).sort((a, b) => b.date.localeCompare(a.date));
  return items.some((last) => {
    if (daysBetween(last.date, today) > MONTH.max) return false;
    const chain = [last];
    for (const item of items) {
      const [next] = chain.slice(-1);
      const gap = daysBetween(item.date, next.date);
      if (gap >= MONTH.min && gap <= MONTH.max && similar(item.amount, next.amount)) chain.push(item);
    }
    if (chain.length < 2) return false;
    const all = items.filter((l) => l.date >= chain[chain.length - 1].date);
    return add(...chain.map((l) => l.amount)) >= MOST * add(...all.map((l) => l.amount));
  });
}

const repeatsOf = (state: NudgeState) => activeCategories(state).filter((c) => isAutomatic(c) && c.per !== "once");

/** What Nudge makes of a category by itself. Other is a mix of things, so it's never fixed as a whole. */
export function looksFixed(state: NudgeState, category: Category, today: string): boolean {
  if (category.type !== "spending" || category.id === OTHER) return false;
  const repeats = isAutomatic(category) || repeatsOf(state).some((c) => c.type === "spending" && (c.into === category.id || squash(c.name) === squash(category.name)));
  return repeats || NAMES.test(category.name) || looksMonthly(state, category.id, today);
}

/** The user's own choice comes first. */
export const isFixed = (state: NudgeState, category: Category, today: string): boolean => category.fixed ?? looksFixed(state, category, today);

/** Where purchases can be typed that are fixed. */
export const fixedCategories = (state: NudgeState, today: string) => loggable(state).filter((c) => c.type === "spending" && isFixed(state, c, today));

/** Tells fixed purchases from flexible ones, by their category or their own name. */
export function fixedTest(state: NudgeState, today: string): (item: Pick<LogItem, "category" | "text">) => boolean {
  const byId = new Map(state.categories.map((c) => [c.id, { fixed: isFixed(state, c, today), chosen: c.fixed !== undefined }]));
  return ({ category, text }) => {
    const found = byId.get(category);
    return found?.fixed || (!found?.chosen && BILLS.test(text.trim()));
  };
}

/** Typed by hand, though it already adds itself. */
export function repeatTest(state: NudgeState): (item: LogItem) => boolean {
  const repeats = repeatsOf(state).filter((c) => c.type === "spending");
  const names = new Set(repeats.map((c) => squash(c.name)));
  return (l) => names.has(squash(l.text)) || repeats.some((c) => (c.into ?? c.id) === l.category && c.per === "month" && similar(c.amount, l.amount));
}

const OFTEN = 4; // times in four weeks
const WINDOW = 38; // a month, and a week for one that's late

/**
 * Fixed costs that don't repeat by themselves, on the days they're expected:
 * a month after each one that was typed in. A category with many small ones
 * goes by the week, and one with only a limit so far counts it on the 1st.
 */
export function fixedToCome(state: NudgeState, today: string): UpcomingEvent[] {
  const end = planEnd(state, today);
  const tomorrow = addDays(today, 1);
  if (end < tomorrow) return [];
  const isFixedItem = fixedTest(state, today);
  const repeats = repeatTest(state);
  const events: UpcomingEvent[] = [];
  const put = (name: string, amount: number, dates: string[]) => events.push(...dates.map((date) => ({ date, amount: -amount, name, kind: "bill" as const })));
  const monthly = (from: string, day: number) => (from > end ? [] : expandRepeatingEvents([{ amount: 0, frequency: "monthly", dayOfMonth: day }], from, end).map((e) => e.date));

  const groups = new Map<string, LogItem[]>();
  for (const l of state.log) if (typed(l) && isFixedItem(l) && !repeats(l) && l.date > addDays(today, -WINDOW) && l.date <= today) groups.set(l.category, [...(groups.get(l.category) ?? []), l]);
  for (const [id, items] of Array.from(groups)) {
    const weekly = items.filter((l) => l.date > addDays(today, -28)).length >= OFTEN ? actualPerWeek(state, today, (l) => l.category === id && isFixedItem(l) && !repeats(l)) : null;
    const name = state.categories.find((c) => c.id === id)?.name ?? "Fixed costs";
    if (weekly) {
      put(name, add(Math.round(weekly * 100) / 100), expandRepeatingEvents([{ amount: 0, frequency: "weekly", firstDate: addDays(today, 7) }], tomorrow, end).map((e) => e.date));
      continue;
    }
    for (const item of items) {
      const paidAgain = items.some((l) => daysBetween(item.date, l.date) >= 24 && similar(l.amount, item.amount));
      if (paidAgain) continue;
      const isTerm = NOT_MONTHLY.test(item.text) || NOT_MONTHLY.test(name);
      if (isTerm && !state.log.some((l) => typed(l) && l.category === id && similar(l.amount, item.amount) && daysBetween(l.date, item.date) >= MONTH.min && daysBetween(l.date, item.date) <= MONTH.max)) continue;
      const day = Number(item.date.slice(8));
      const [first, ...rest] = expandRepeatingEvents([{ amount: 0, frequency: "monthly", dayOfMonth: day }], addDays(item.date, 20), later(end, addDays(item.date, 60))).map((e) => e.date);
      // Late is still to come, unless it was due before setup, when the balance already knew.
      const late = first <= today && first >= (state.startedOn ?? first);
      put(name, item.amount, [...(first > today ? [first] : late ? [tomorrow] : []), ...rest].filter((date) => date > today && date <= end));
    }
  }
  for (const c of fixedCategories(state, today)) {
    if (c.amount > 0 && !groups.has(c.id) && !repeatsOf(state).some((r) => (r.into ?? r.id) === c.id)) put(c.name, perMonth(c), monthly(tomorrow, 1));
  }
  return events.sort((a, b) => a.date.localeCompare(b.date));
}
