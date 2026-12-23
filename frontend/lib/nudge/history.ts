/** Looking back at past months. Nothing here changes the balance or this week. Months are "YYYY-MM". */
import { perMonth } from "./categories";
import { add } from "./money";
import { roundUp } from "./plan-view";
import { OTHER, type Category, type LogItem, type NudgeState, type PastMonth } from "./state";

const REPEATS = 3;
const MONTHS_TO_PICK = 24;

export const monthOf = (date: string) => date.slice(0, 7);

export function addMonths(month: string, count: number): string {
  const index = Number(month.slice(0, 4)) * 12 + Number(month.slice(5)) - 1 + count;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
}

/** "March 2026" */
export function monthName(month: string): string {
  return new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", month: "long", year: "numeric" });
}

// --- Typed months ---------------------------------------------------------------

const typedMonth = (state: NudgeState, month: string) => state.history.find((past) => past.month === month);

/** Adds a month, or replaces it if it's already there. */
export function savePastMonth(state: NudgeState, month: string, totals: Record<string, number>): NudgeState {
  const past: PastMonth = { month, totals };
  return { ...state, history: [...state.history.filter((p) => p.month !== month), past].sort((a, b) => a.month.localeCompare(b.month)) };
}

export const deletePastMonth = (state: NudgeState, month: string): NudgeState => ({
  ...state,
  history: state.history.filter((past) => past.month !== month),
});

/** Finished months from the last two years that haven't been typed in, newest first. */
export function monthsToAdd(state: NudgeState, today: string): string[] {
  return Array.from({ length: MONTHS_TO_PICK }, (_, i) => addMonths(monthOf(today), -1 - i)).filter((month) => !typedMonth(state, month));
}

// --- One month --------------------------------------------------------------------

/** Everything paid from a category. Goals, Coming up items and extra money aren't in one. */
const inCategory = (item: LogItem) => item.kind !== "planned" && item.kind !== "income";
const loggedIn = (state: NudgeState, month: string): LogItem[] => state.log.filter((l) => inCategory(l) && monthOf(l.date) === month);

export interface MonthSpending {
  /** Typed totals stand for the whole month, so they replace anything logged in it. */
  source: "typed" | "logged" | null;
  spent: number;
  saved: number;
  byCategory: Record<string, number>;
}

export function monthSpending(state: NudgeState, month: string): MonthSpending {
  const typed = typedMonth(state, month);
  const items = loggedIn(state, month);
  const byCategory = Object.fromEntries(
    state.categories.map((c) => [c.id, typed ? typed.totals[c.id] ?? 0 : add(...items.filter((l) => l.category === c.id).map((l) => l.amount))])
  );
  const totalOf = (type: Category["type"]) => add(...state.categories.filter((c) => c.type === type).map((c) => byCategory[c.id]));
  return { source: typed ? "typed" : items.length > 0 ? "logged" : null, spent: totalOf("spending"), saved: totalOf("saving"), byCategory };
}

export interface CategoryMonth {
  category: Category;
  used: number;
  planned: number;
  over: number;
}

export interface MonthView extends MonthSpending {
  spending: CategoryMonth[];
  saving: CategoryMonth[];
  repeats: { name: string; times: number; total: number }[];
}

export function monthView(state: NudgeState, month: string): MonthView {
  const totals = monthSpending(state, month);
  const groups = new Map<string, LogItem[]>();
  for (const item of loggedIn(state, month)) {
    const word = item.text.split(" ")[0];
    if (item.amount > 0 && item.kind === undefined && word !== "purchase") groups.set(word, [...(groups.get(word) ?? []), item]);
  }
  const rows = (type: Category["type"]) =>
    state.categories
      .filter((c) => c.type === type && (!c.removed || totals.byCategory[c.id] !== 0))
      .map((category) => {
        const used = totals.byCategory[category.id];
        const planned = perMonth(category);
        return { category, used, planned, over: Math.max(0, add(used, -planned)) };
      });
  return {
    ...totals,
    spending: rows("spending"),
    saving: rows("saving"),
    repeats: Array.from(groups)
      .filter(([, items]) => items.length >= 2)
      .map(([word, items]) => ({ name: word.charAt(0).toUpperCase() + word.slice(1), times: items.length, total: add(...items.map((l) => l.amount)) }))
      .sort((a, b) => b.total - a.total)
      .slice(0, REPEATS),
  };
}

const monthsWithData = (state: NudgeState) =>
  Array.from(new Set([...state.history.map((past) => past.month), ...state.log.filter(inCategory).map((l) => monthOf(l.date))]));

/** The first month with anything in it, or this one. */
export const firstMonth = (state: NudgeState, today: string): string =>
  monthsWithData(state).reduce((first, month) => (month < first ? month : first), monthOf(today));

// --- One year -----------------------------------------------------------------------

/** Colors run out after this many categories, so the smaller ones are drawn as part of Other. */
const GROUPS = 6;

export interface YearMonth {
  month: string;
  source: MonthSpending["source"];
  spent: number;
  saved: number;
  /** What was spent on each of the view's groups. Never negative, so they can be drawn. */
  parts: number[];
  future: boolean;
}

export interface YearView {
  /** The biggest spending categories of all time, so colors stay the same from year to year. Other is last. */
  groups: { id: string; name: string }[];
  months: YearMonth[];
  /** Amounts with a gridline, from $0 up. */
  ticks: number[];
  /** Finished months only, since this one is still going. Null if there are none. */
  stats: { count: number; averageSpent: number; averageSaved: number; biggest: YearMonth; smallest: YearMonth } | null;
}

export function yearView(state: NudgeState, year: string, today: string): YearView {
  const all = monthsWithData(state).map((month) => monthSpending(state, month).byCategory);
  const everSpent = (c: Category) => add(...all.map((byCategory) => byCategory[c.id]));
  const spending = state.categories.filter((c) => c.type === "spending");
  const biggest = spending
    .filter((c) => c.id !== OTHER && everSpent(c) > 0)
    .sort((a, b) => everSpent(b) - everSpent(a))
    .slice(0, GROUPS);
  const named = spending.filter((c) => biggest.includes(c));
  const rest = spending.filter((c) => !biggest.includes(c));
  const now = monthOf(today);
  const months = Array.from({ length: 12 }, (_, i): YearMonth => {
    const month = addMonths(`${year}-01`, i);
    const { source, spent, saved, byCategory } = monthSpending(state, month);
    const parts = [...named.map((c) => byCategory[c.id]), add(...rest.map((c) => byCategory[c.id]))].map((amount) => Math.max(0, amount));
    return { month, source, spent, saved, parts, future: month > now };
  });
  const highest = Math.max(1, ...months.map((m) => Math.max(m.saved, add(...m.parts))));
  const step = roundUp(highest / 4);
  const done = months.filter((m) => m.source && m.month < now);
  return {
    groups: [...named.map(({ id, name }) => ({ id, name })), { id: OTHER, name: state.categories.find((c) => c.id === OTHER)!.name }],
    months,
    ticks: Array.from({ length: Math.ceil(highest / step) + 1 }, (_, i) => i * step),
    stats:
      done.length === 0
        ? null
        : {
            count: done.length,
            averageSpent: add(...done.map((m) => m.spent)) / done.length,
            averageSaved: add(...done.map((m) => m.saved)) / done.length,
            biggest: done.reduce((a, b) => (b.spent > a.spent ? b : a)),
            smallest: done.reduce((a, b) => (b.spent < a.spent ? b : a)),
          },
  };
}
