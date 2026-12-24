/** What kind of category something is, and what it comes to over a week or a month. */
import { add } from "./money";
import type { Category, Frequency, LogItem, NudgeState, Per } from "./state";

/** Still in use. Removed ones are only kept for History. */
export const activeCategories = (state: NudgeState) => state.categories.filter((c) => !c.removed);

/** Has a due date, so it pays itself. */
export const isAutomatic = (category: Category) => category.next !== undefined;

/** Where typed purchases can go. */
export const loggable = (state: NudgeState) => activeCategories(state).filter((c) => !isAutomatic(c));

/** Everyday spending, which "Left to spend" is made of. */
export const isBudget = (category: Category) => category.type === "spending" && !category.removed && !isAutomatic(category);

/** Goes into savings or investments, so it isn't spent. */
export const isPutAside = (category: Category) => category.type !== "spending";

/** These come out of the plan, so changing one changes what's safe to spend. */
export const affectsPlan = (category: Category) => isPutAside(category) || isAutomatic(category);

/** Income that's still expected. */
export const activeIncomes = (state: NudgeState) => state.incomes.filter((i) => !i.removed);

export const PER_YEAR: Record<Per, number> = { week: 52, biweekly: 26, month: 12, once: 0 };
export const perWeek = (category: Category) => (category.per === "week" ? category.amount : (category.amount * PER_YEAR[category.per]) / 52);
/** For something that happens once, all of it. */
export const perMonth = (category: Category) => (category.per === "month" || category.per === "once" ? category.amount : add((category.amount * PER_YEAR[category.per]) / 12));

const INCOME_PER_YEAR: Record<Frequency, number> = { weekly: 52, biweekly: 26, monthly: 12, once: 0 };

/** A usual month: everything that repeats, without one-time items or goals. */
export function usualMonth(state: NudgeState): { earned: number; spent: number; invested: number; saved: number; aside: number } {
  const repeating = activeCategories(state).filter((c) => c.per !== "once");
  // A year's worth first, so the only rounding is at the end.
  const total = (type: Category["type"]) => add(repeating.filter((c) => c.type === type).reduce((sum, c) => sum + c.amount * PER_YEAR[c.per], 0) / 12);
  const earned = add(activeIncomes(state).reduce((sum, i) => sum + i.amount * INCOME_PER_YEAR[i.frequency], 0) / 12);
  const spent = total("spending");
  const invested = total("investing");
  return { earned, spent, invested, saved: add(earned, -spent, -invested), aside: total("saving") };
}

/** What a logged item counts as once it's in this category. */
export function kindIn(category: Category | undefined, kind: LogItem["kind"]): LogItem["kind"] {
  if (kind === "bill" || kind === "planned" || kind === "income") return kind;
  if (category && isPutAside(category)) return "saving";
  return kind === "saving" ? undefined : kind;
}

export function withKind(item: LogItem, kind: LogItem["kind"]): LogItem {
  const { kind: _old, ...rest } = item;
  return kind ? { ...rest, kind } : rest;
}
