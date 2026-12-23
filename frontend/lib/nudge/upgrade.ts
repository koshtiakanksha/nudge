/** Moves older data to one monthly budget, one invest goal, and categories that are only names. Nothing is dropped. */
import { isAutomatic, usualMonth } from "./categories";
import { monthOf } from "./history";
import type { Category, NudgeState } from "./state";
import { replanWeek } from "./week";

/**
 * - The budget is what every category came to in a usual month.
 * - The invest goal is what investments came to. It starts this month, so nothing is waiting yet.
 * - A category that paid itself becomes a category plus a payment that repeats in it.
 *
 * Running it again does nothing.
 */
export function upgrade(state: NudgeState, today: string): NudgeState {
  if (state.budget !== undefined && state.investGoals !== undefined) return state;
  const { spent, invested } = usualMonth(state);
  const next: NudgeState = {
    ...state,
    categories: state.categories.flatMap((c): Category[] => {
      if (c.removed || c.into || !isAutomatic(c) || c.per === "once") return [c];
      return [{ id: c.id, name: c.name, amount: 0, per: "month", type: c.type }, { ...c, id: `${c.id}-repeat`, into: c.id }];
    }),
    budget: state.budget !== undefined ? state.budget : spent > 0 ? spent : null,
    investGoals: state.investGoals ?? (invested > 0 ? [{ from: monthOf(today), amount: invested }] : []),
  };
  return next.setupDone ? replanWeek(next, today) : next;
}
