/** Where the money is heading: one expected line and a likely range around it. */
import { addDays, computeRunway, type RunwayResult } from "../runway";
import { activeCategories, isAutomatic, isBudget, perMonth, perWeek } from "./categories";
import { daysBetween } from "./dates";
import { add, toCents, toDollars } from "./money";
import { netByDay, planEnd, upcoming } from "./schedule";
import { isEveryday, type NudgeState } from "./state";
import { spentBetween } from "./week";

const RUNS = 300;
const WOBBLE = 0.25; // weekly spending varies by about this much
const SURPRISE_CHANCE = 0.12; // chance of a surprise cost each week
const SURPRISE_MIN = 50;
const SURPRISE_MAX = 200;
export const AVERAGE_SURPRISE = SURPRISE_CHANCE * ((SURPRISE_MIN + SURPRISE_MAX) / 2);

/** What's left of the monthly budget after payments that repeat, which are already in the plan. */
function everydayBudget(state: NudgeState, budget: number): number {
  const repeating = activeCategories(state).filter((c) => c.type === "spending" && isAutomatic(c) && c.per !== "once");
  return (Math.max(0, add(budget, ...repeating.map((c) => -perMonth(c)))) * 12) / 52;
}

/** Everyday spending only. Bills and saving are already in the plan. */
export const budgetPerWeek = (state: NudgeState) =>
  state.budget === undefined ? add(...state.categories.filter(isBudget).map(perWeek)) : everydayBudget(state, state.budget ?? 0);

/** Days from the first logged purchase to today. */
export function loggedDays(state: NudgeState, today: string): number {
  const dates = state.log.filter((l) => isEveryday(l) && !l.historyOnly).map((l) => l.date);
  if (dates.length === 0) return 0;
  return Math.max(0, daysBetween(dates.reduce((a, b) => (a < b ? a : b)), today) + 1);
}

/** Average week over the last 28 days, or null with less than two weeks of history. */
export function actualPerWeek(state: NudgeState, today: string): number | null {
  const days = Math.min(28, loggedDays(state, today));
  return days < 14 ? null : (Math.max(0, spentBetween(state, addDays(today, 1 - days), today)) / days) * 7;
}

/** Without a budget, the forecast has to wait for two weeks of history. */
export const paceKnown = (state: NudgeState, today: string) => state.budget !== null || actualPerWeek(state, today) !== null;

/** The budget until there's enough history, then halfway between the two. */
export function usualPerWeek(state: NudgeState, today: string): number {
  const planned = budgetPerWeek(state);
  const actual = actualPerWeek(state, today);
  if (state.budget === null) return actual ?? 0;
  return actual === null ? planned : (planned + actual) / 2;
}

/** Repeatable random numbers, so the range doesn't jump each time the page draws. */
function randomSource(seed: number) {
  const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const normal = () => Math.sqrt(-2 * Math.log(next())) * Math.cos(2 * Math.PI * next());
  return { next, normal };
}

export interface Simulation {
  /** Percent of futures that never go below $0. Only 0 or 100 when that's true of all of them. */
  sure: number;
  /** 8 in 10 futures are between these on each day. */
  low: number[];
  high: number[];
}

export function simulate(balance: number, net: number[], perWeek: number, runs = RUNS): Simulation {
  const random = randomSource(11);
  const byDay = net.map(() => new Float64Array(runs));
  let safe = 0;
  for (let run = 0; run < runs; run++) {
    let left = toCents(balance);
    let perDay = 0;
    let stayedUp = true;
    net.forEach((change, day) => {
      left += change;
      if (day % 7 === 0) {
        perDay = (toCents(perWeek) / 7) * Math.max(0, 1 + WOBBLE * random.normal());
        if (random.next() < SURPRISE_CHANCE) left -= toCents(SURPRISE_MIN + random.next() * (SURPRISE_MAX - SURPRISE_MIN));
      }
      left -= perDay;
      if (left < 0) stayedUp = false;
      byDay[day][run] = left;
    });
    if (stayedUp) safe++;
  }
  byDay.forEach((values) => values.sort());
  const at = (share: number) => byDay.map((values) => toDollars(Math.round(values[Math.floor(share * (runs - 1))])));
  const percent = Math.round((safe / runs) * 100);
  const sure = safe === runs ? 100 : safe === 0 ? 0 : Math.min(99, Math.max(1, percent));
  return { sure, low: at(0.1), high: at(0.9) };
}

export interface Forecast extends Simulation {
  usualPerWeek: number;
  /** Run-out day, tightest day and ending balance for the line. */
  runway: RunwayResult;
  /** Expected balance at the end of each day, starting today. */
  line: number[];
}

/** Run-out day, tightest day and ending balance at a steady weekly spend. */
export function runwayAt(state: NudgeState, today: string, weeklySpending: number): RunwayResult {
  const events = upcoming(state, today);
  return computeRunway({
    startDate: today,
    endDate: planEnd(state, today),
    moneyNow: state.balance,
    incomeEvents: events.filter((e) => e.amount > 0),
    bills: events.filter((e) => e.amount < 0).map((e) => ({ date: e.date, amount: -e.amount })),
    weeklySpending,
  });
}

/** Null once the plan's end date has passed. */
export function forecast(state: NudgeState, today: string): Forecast | null {
  const end = planEnd(state, today);
  if (end < today) return null;
  const events = upcoming(state, today);
  const usual = usualPerWeek(state, today);
  // The range includes surprise costs, so the line has to include their average.
  const expectedCents = toCents(usual + AVERAGE_SURPRISE);
  const net = netByDay(events, today, end);

  let beforeSpending = toCents(state.balance);
  const line = net.map((change, i) => {
    beforeSpending += change;
    return toDollars(Math.round((beforeSpending * 7 - expectedCents * (i + 1)) / 7));
  });
  const runway = runwayAt(state, today, toDollars(expectedCents));
  return { ...simulate(state.balance, net, usual), usualPerWeek: usual, runway, line };
}
