/** Wording and chart positions for the Plan tab. The maths lives in forecast.ts and week.ts. */
import { addDays } from "../runway";
import { daysBetween, earlier, shortDay, sundayOf } from "./dates";
import { AVERAGE_SURPRISE, forecast, runwayAt, type Forecast } from "./forecast";
import { exactMoney, money } from "./money";
import { planEnd, upcoming, type UpcomingEvent } from "./schedule";
import type { Goal, NudgeState, PlannedItem } from "./state";
import { laterWeeks, thisWeek } from "./week";
import { addPlan } from "./actions";

const TIGHT = 100;

export function planHeadline(f: Forecast, state: NudgeState, today: string): { title: string; note: string; good: boolean } {
  const { runOutDate, endingBalance, lowestBalance, lowestBalanceDate } = f.runway;
  const pace = `At your usual ${money(f.usualPerWeek)} a week, plus ${money(AVERAGE_SURPRISE)} a week for surprises.`;
  if (runOutDate) {
    const spendingLess = runwayAt(state, today, 0).runOutDate === null;
    return {
      title: `Money runs out around ${shortDay(runOutDate)}.`,
      note: `${pace} ${spendingLess ? "Follow the weekly amounts below to stay on track." : "Spending less won't be enough on its own. You'd need more income or lower bills."}`,
      good: false,
    };
  }
  const tight = lowestBalance < state.cushion + TIGHT ? ` It gets tight around ${shortDay(lowestBalanceDate)}.` : "";
  return { title: `You should reach ${shortDay(planEnd(state, today))} with ${money(Math.floor(endingBalance))} left.`, note: `${pace}${tight}`, good: true };
}

/** "$110 short" reads better than "-$110". */
export const balanceText = (balance: number) => (balance < 0 ? `${money(Math.ceil(-balance))} short` : money(Math.floor(balance)));

// --- Chart --------------------------------------------------------------------

/** A round number of dollars at or above this one: 1, 2 or 5 followed by zeros. */
export function roundUp(value: number): number {
  const size = 10 ** Math.floor(Math.log10(Math.max(value, 10)));
  return [1, 2, 5, 10].map((step) => step * size).find((step) => step >= value)!;
}

export interface Chart {
  /** SVG points, as percentages of the width and height from the top left. */
  line: string;
  band: string;
  x: (day: number) => number;
  y: (dollars: number) => number;
  /** Amounts with a gridline. Always includes $0. */
  ticks: number[];
  months: { x: number; label: string }[];
}

export function chart(f: Pick<Forecast, "line" | "low" | "high">, today: string): Chart {
  const highest = Math.max(1, ...f.high, ...f.line);
  const lowest = Math.min(0, ...f.low, ...f.line);
  const step = roundUp((highest - lowest) / 4);
  const top = Math.ceil(highest / step) * step;
  const bottom = Math.floor(lowest / step) * step;
  const last = f.line.length - 1;
  const x = (day: number) => (last === 0 ? 0 : (day / last) * 100);
  const y = (dollars: number) => ((top - dollars) / (top - bottom)) * 100;
  // A one-day plan still needs two points to draw a line.
  const days = last === 0 ? [0, 0] : f.line.map((_, i) => i);
  const points = (values: number[], order = days) =>
    order.map((day, i) => `${(last === 0 ? (i / 1) * 100 : x(day)).toFixed(2)},${y(values[day]).toFixed(2)}`).join(" ");
  const backwards = [...days].reverse();
  const lowEdge = backwards.map((day, i) => `${(last === 0 ? (1 - i) * 100 : x(day)).toFixed(2)},${y(f.low[day]).toFixed(2)}`).join(" ");

  const firsts = f.line.map((_, i) => i).filter((i) => i > 0 && addDays(today, i).endsWith("-01"));
  const every = Math.ceil(firsts.length / 5);
  const months = firsts
    .filter((_, i) => i % every === 0)
    .map((i) => ({ x: x(i), label: shortDay(addDays(today, i)).split(" ")[0] }))
    .filter((month) => month.x > 12 && month.x < 96);
  const ticks = Array.from({ length: Math.round((top - bottom) / step) + 1 }, (_, i) => bottom + i * step + 0);
  return { line: points(f.line), band: `${points(f.high)} ${lowEdge}`, x, y, ticks, months };
}

export function dayText(f: Forecast, today: string, day: number): string {
  const range = `${money(f.low[day])} to ${money(f.high[day])}`;
  return `${day === 0 ? "Today" : shortDay(addDays(today, day))}: about ${money(f.line[day])}, likely ${range}`;
}

// --- Goals, Coming up and weeks ----------------------------------------------------

export const setAsidePerWeek = (goal: Goal, today: string) => goal.amount / Math.max(1, daysBetween(today, goal.date) / 7);

/** What a Coming up item would change, before it's added. */
export function comingUpText(state: NudgeState, plan: PlannedItem, today: string): string {
  const next = addPlan(state, plan, today);
  const ends = (s: NudgeState) => balanceText(forecast(s, today)!.runway.endingBalance);
  const left = (s: NudgeState) => {
    const amount = thisWeek(s, today).left;
    return amount < 0 ? `${money(Math.ceil(-amount))} over` : money(Math.floor(amount));
  };
  const week = left(state) === left(next) ? "This week's maximum stays the same." : `This week's maximum: ${left(state)} → ${left(next)}.`;
  return `End of plan: ${ends(state)} → ${ends(next)}. ${week}`;
}

export interface WeekRow {
  label: string;
  amount: string;
  events: string;
  warning: string | null;
}

const eventText = (e: UpcomingEvent) => `${e.amount > 0 ? "+" : "−"}${exactMoney(Math.abs(e.amount))} ${e.name}`;

export function weekRows(state: NudgeState, today: string, count: number): WeekRow[] {
  const sunday = earlier(sundayOf(today), planEnd(state, today));
  const now: WeekRow = {
    label: "Rest of this week",
    amount: money(Math.max(0, Math.floor(thisWeek(state, today).left))),
    events: upcoming(state, today).filter((e) => e.date <= sunday).map(eventText).join(" · "),
    warning: null,
  };
  const later = laterWeeks(state, today).slice(0, count - 1).map((week) => ({
    label: `Week of ${shortDay(week.start)}`,
    amount: money(Math.floor(week.amount)),
    events: week.events.map(eventText).join(" · "),
    warning: week.shortBy > 0 ? `${money(Math.ceil(week.shortBy))} short of your cushion by ${shortDay(week.limitedBy)}` : null,
  }));
  return [now, ...later];
}
