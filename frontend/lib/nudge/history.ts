/** Looking back at past months. Nothing here changes the balance or this week. Months are "YYYY-MM". */
import { perMonth } from "./categories";
import { add, roundUp } from "./money";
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
export function savePastMonth(state: NudgeState, month: string, totals: Record<string, number>, income?: Record<string, number>): NudgeState {
  const past: PastMonth = { month, totals, ...(income ? { income } : {}) };
  return {
    ...state,
    history: [...state.history.filter((p) => p.month !== month), past].sort((a, b) => a.month.localeCompare(b.month)),
    log: state.log.map((l) => (l.onTop && monthOf(l.date) === month ? { ...l, onTop: undefined } : l)), // the new totals include it
  };
}

export const deletePastMonth = (state: NudgeState, month: string): NudgeState => ({
  ...state,
  history: state.history.filter((past) => past.month !== month),
});

/** Finished months from the last two years, newest first. */
export const pastMonths = (today: string) => Array.from({ length: MONTHS_TO_PICK }, (_, i) => addMonths(monthOf(today), -1 - i));

/** The ones that haven't been typed in. */
export function monthsToAdd(state: NudgeState, today: string): string[] {
  return pastMonths(today).filter((month) => !typedMonth(state, month));
}

// --- One month --------------------------------------------------------------------

const loggedIn = (state: NudgeState, month: string): LogItem[] => state.log.filter((l) => monthOf(l.date) === month);
const isIncome = (item: LogItem) => item.kind === "income" || (item.kind === "planned" && item.amount < 0);
const isGoal = (item: LogItem) => item.kind === "planned" && item.amount >= 0;

export interface MonthSpending {
  /** Typed totals stand for the whole month, so they replace anything logged in it. */
  source: "typed" | "logged" | null;
  /** Money in. Null if it isn't known, because the month was typed without any. */
  earned: number | null;
  spent: number;
  /** Put into investments. */
  invested: number;
  /** Money in that wasn't spent or invested, so it includes what's still in the account. Negative if more went out. */
  saved: number | null;
  /** The part put into Saving categories. */
  aside: number;
  /** Goals paid for. Part of what was spent. */
  goals: number;
  byCategory: Record<string, number>;
  /** By income, with anything else under Other. */
  byIncome: Record<string, number>;
}

export function monthSpending(state: NudgeState, month: string): MonthSpending {
  const typed = typedMonth(state, month);
  const items = loggedIn(state, month);
  const total = (list: LogItem[]) => add(...list.map((l) => l.amount));
  /** One-time items added with a past date aren't in the typed totals, unless they were typed there too. */
  const sum = (typedTotals: Record<string, number> | undefined, id: string, list: LogItem[]) =>
    typedTotals ? add(typedTotals[id] ?? Math.abs(total(list.filter((l) => l.historyOnly && !l.onTop))), total(list.filter((l) => l.onTop))) : total(list);

  const paid = items.filter((l) => !isIncome(l) && !isGoal(l));
  const byCategory = Object.fromEntries(state.categories.map((c) => [c.id, sum(typed?.totals, c.id, paid.filter((l) => l.category === c.id))]));
  const income = items.filter(isIncome).map((l) => ({ ...l, amount: -l.amount }));
  const byIncome = Object.fromEntries([...state.incomes.map((i) => i.id), OTHER].map((id) => [id, sum(typed?.income, id, income.filter((l) => (l.source ?? OTHER) === id))]));

  const source = typed ? "typed" : items.length > 0 ? "logged" : null;
  const totalOf = (type: Category["type"]) => add(...state.categories.filter((c) => c.type === type).map((c) => byCategory[c.id]));
  const goals = total(items.filter(isGoal));
  const spent = add(totalOf("spending"), goals);
  const known = source === "logged" || typed?.income || income.length > 0;
  const earned = known ? add(...Object.values(byIncome)) : null;
  const invested = totalOf("investing");
  return { source, earned, spent, invested, saved: earned === null ? null : add(earned, -spent, -invested), aside: totalOf("saving"), goals, byCategory, byIncome };
}

export interface CategoryMonth {
  category: Category;
  used: number;
  planned: number;
  over: number;
}

export interface MonthView extends MonthSpending {
  income: { id: string; name: string; amount: number }[];
  spending: CategoryMonth[];
  saving: CategoryMonth[];
  investing: CategoryMonth[];
  repeats: { name: string; times: number; total: number }[];
}

export function monthView(state: NudgeState, month: string): MonthView {
  const totals = monthSpending(state, month);
  const groups = new Map<string, LogItem[]>();
  for (const item of loggedIn(state, month)) {
    const word = item.text.split(" ")[0].toLowerCase();
    if (item.amount > 0 && item.kind === undefined && word !== "purchase") groups.set(word, [...(groups.get(word) ?? []), item]);
  }
  const rows = (type: Category["type"]) =>
    state.categories
      .filter((c) => c.type === type && ((!c.removed && c.per !== "once") || totals.byCategory[c.id] !== 0))
      .map((category) => {
        const used = totals.byCategory[category.id];
        const planned = perMonth(category);
        return { category, used, planned, over: Math.max(0, add(used, -planned)) };
      });
  return {
    ...totals,
    income: [...state.incomes, { id: OTHER, name: "Other income" }]
      .map(({ id, name }) => ({ id, name, amount: totals.byIncome[id] }))
      .filter((row) => row.amount !== 0),
    spending: rows("spending"),
    saving: rows("saving"),
    investing: rows("investing"),
    repeats: Array.from(groups)
      .filter(([, items]) => items.length >= 2)
      .map(([word, items]) => ({ name: word.charAt(0).toUpperCase() + word.slice(1), times: items.length, total: add(...items.map((l) => l.amount)) }))
      .sort((a, b) => b.total - a.total)
      .slice(0, REPEATS),
  };
}

export const monthsWithData = (state: NudgeState) =>
  Array.from(new Set([...state.history.map((past) => past.month), ...state.log.map((l) => monthOf(l.date))]));

/** The first month with anything in it, or this one. */
export const firstMonth = (state: NudgeState, today: string): string =>
  monthsWithData(state).reduce((first, month) => (month < first ? month : first), monthOf(today));

// --- One year -----------------------------------------------------------------------

/** Colors run out after this many categories, so the smaller ones are drawn as part of Other. */
const GROUPS = 6;

export interface YearMonth {
  month: string;
  source: MonthSpending["source"];
  earned: number | null;
  spent: number;
  invested: number;
  saved: number | null;
  aside: number;
  /** What was spent on each of the view's groups. Never negative, so they can be drawn. */
  parts: number[];
  future: boolean;
}

export interface YearView {
  /** The biggest spending categories of all time, so colors stay the same from year to year. Other is last, and includes goals and one-time items. */
  groups: { id: string; name: string }[];
  months: YearMonth[];
  /** Amounts with a gridline, from $0 up. */
  ticks: number[];
  /** The whole year so far. Saved only counts months with income, or it would look worse than it was. */
  totals: { earned: number | null; spent: number; invested: number; saved: number | null; aside: number; withoutIncome: number };
  /** Finished months only, since this one is still going. Null if there are none. Average saved needs months with income. */
  stats: { count: number; averageSpent: number; averageInvested: number; averageSaved: number | null; biggest: YearMonth; smallest: YearMonth } | null;
}

export function yearView(state: NudgeState, year: string, today: string): YearView {
  const all = monthsWithData(state).map((month) => monthSpending(state, month).byCategory);
  const everSpent = (c: Category) => add(...all.map((byCategory) => byCategory[c.id]));
  const spending = state.categories.filter((c) => c.type === "spending");
  const biggest = spending
    .filter((c) => c.id !== OTHER && c.per !== "once" && everSpent(c) > 0)
    .sort((a, b) => everSpent(b) - everSpent(a))
    .slice(0, GROUPS);
  const named = spending.filter((c) => biggest.includes(c));
  const rest = spending.filter((c) => !biggest.includes(c));
  const now = monthOf(today);
  const months = Array.from({ length: 12 }, (_, i): YearMonth => {
    const month = addMonths(`${year}-01`, i);
    const { source, earned, spent, invested, saved, aside, goals, byCategory } = monthSpending(state, month);
    const parts = [...named.map((c) => byCategory[c.id]), add(goals, ...rest.map((c) => byCategory[c.id]))].map((amount) => Math.max(0, amount));
    return { month, source, earned, spent, invested, saved, aside, parts, future: month > now };
  });
  const highest = Math.max(1, ...months.map((m) => Math.max(add(Math.max(0, m.saved ?? 0), m.invested), add(...m.parts))));
  const step = roundUp(highest / 4);
  const filled = months.filter((m) => m.source);
  const withIncome = filled.filter((m) => m.earned !== null);
  const total = (list: YearMonth[], field: "earned" | "spent" | "invested" | "saved" | "aside") => add(...list.map((m) => m[field] ?? 0));
  const done = months.filter((m) => m.source && m.month < now);
  const doneWithIncome = done.filter((m) => m.earned !== null);
  return {
    groups: [...named.map(({ id, name }) => ({ id, name })), { id: OTHER, name: state.categories.find((c) => c.id === OTHER)!.name }],
    months,
    ticks: Array.from({ length: Math.ceil(highest / step) + 1 }, (_, i) => i * step),
    totals: {
      earned: withIncome.length > 0 ? total(withIncome, "earned") : null,
      spent: total(filled, "spent"),
      invested: total(filled, "invested"),
      saved: withIncome.length > 0 ? total(withIncome, "saved") : null,
      // Both parts of the note under Saved have to come from the same months.
      aside: total(withIncome.length > 0 ? withIncome : filled, "aside"),
      withoutIncome: filled.length - withIncome.length,
    },
    stats:
      done.length === 0
        ? null
        : {
            count: done.length,
            averageSpent: add(...done.map((m) => m.spent)) / done.length,
            averageInvested: total(done, "invested") / done.length,
            averageSaved: doneWithIncome.length > 0 ? total(doneWithIncome, "saved") / doneWithIncome.length : null,
            biggest: done.reduce((a, b) => (b.spent > a.spent ? b : a)),
            smallest: done.reduce((a, b) => (b.spent < a.spent ? b : a)),
          },
  };
}
