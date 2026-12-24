/** The monthly invest goal. What isn't invested by the end of a month waits, set aside, until it is. */
import { monthEnd } from "./dates";
import { addMonths, monthOf, monthSpending } from "./history";
import { add } from "./money";
import type { UpcomingEvent } from "./schedule";
import type { NudgeState } from "./state";

/** The goal for a month, or 0 without one. */
export const goalFor = (state: NudgeState, month: string) => (state.investGoals ?? []).filter((g) => g.from <= month).at(-1)?.amount ?? 0;

/** The goal as it was typed. */
export function typedGoal(state: NudgeState, month: string): { amount: number; per: "week" | "biweekly" | "month" } {
  const goal = (state.investGoals ?? []).filter((g) => g.from <= month).at(-1);
  return goal?.typed ?? { amount: goal?.amount ?? 0, per: "month" };
}

export interface Investing {
  goal: number;
  invested: number;
  /** Skipped in earlier months and still not invested. */
  waiting: number;
  /** Still to do of this month's own goal. */
  left: number;
}

/** Money invested in a month goes to what was waiting first, then to that month's goal. */
export function investing(state: NudgeState, month: string): Investing {
  const goals = state.investGoals ?? [];
  let waiting = 0;
  let result: Investing = { goal: goalFor(state, month), invested: monthSpending(state, month).invested, waiting: 0, left: 0 };
  if (goals.length === 0) return result;
  for (let at = goals[0].from; at <= month; at = addMonths(at, 1)) {
    if (goals.some((g) => g.from === at && g.fresh)) waiting = 0;
    const goal = goalFor(state, at);
    const invested = Math.max(0, monthSpending(state, at).invested);
    const stillWaiting = Math.max(0, add(waiting, -invested));
    const left = Math.max(0, add(goal, -Math.max(0, add(invested, -waiting))));
    result = { goal, invested, waiting: stillWaiting, left };
    waiting = add(stillWaiting, left);
  }
  return result;
}

/**
 * Keeps the goal out of what can be spent: anything waiting from today, and the
 * rest by the end of each month, less what's due to invest itself by then.
 */
export function investEvents(state: NudgeState, today: string, end: string, automatic: { date: string; amount: number }[]): UpcomingEvent[] {
  if (!state.investGoals?.length) return [];
  const now = investing(state, monthOf(today));
  const events: UpcomingEvent[] = [];
  const hold = (date: string, amount: number, name: string) => amount > 0 && events.push({ date, amount: -amount, name, kind: "saving" });
  const dueIn = (month: string) => add(...automatic.filter((a) => monthOf(a.date) === month).map((a) => a.amount));
  hold(today, now.waiting, "Waiting to invest");
  for (let month = monthOf(today); monthEnd(`${month}-01`) <= end; month = addMonths(month, 1)) {
    hold(monthEnd(`${month}-01`), add(month === monthOf(today) ? now.left : goalFor(state, month), -dueIn(month)), "Invest goal");
  }
  return events;
}
