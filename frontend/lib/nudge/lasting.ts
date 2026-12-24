/** "Will my money last?": the money there is today, against what's to come and what's really spent each week. */
import { addDays, type RunwayResult } from "../runway";
import { activeCategories, isAutomatic, isBudget, perWeek } from "./categories";
import { daysBetween, shortDay } from "./dates";
import { actualPerWeek, budgetPerWeek, runwayAt } from "./forecast";
import { add, money, toCents, toDollars } from "./money";
import { chart, type Chart } from "./plan-view";
import { netByDay, planEnd, upcoming } from "./schedule";
import { isEveryday, OTHER, type LogItem, type NudgeState } from "./state";
import { categoryOfKind, squash } from "./stores";
import { rentTest } from "./rent";

export interface Pace {
  perWeek: number;
  /** "limits" until there are two weeks of purchases. */
  from: "spent" | "limits";
}

/**
 * The average week over the last four, without what already repeats by itself.
 * Rent that's typed in by hand comes once a month, so it counts as a week's
 * share of a month, whatever the number of days so far.
 */
export function weeklyPace(state: NudgeState, today: string): Pace | null {
  const isRent = rentTest(state);
  const repeats = activeCategories(state).filter((c) => isAutomatic(c) && c.per !== "once");
  const names = new Set(repeats.map((c) => squash(c.name)));
  const rentRepeats = repeats.some((c) => isRent({ category: c.into ?? c.id, text: c.name }));
  const byHand = (l: LogItem) => !names.has(squash(l.text));
  const spent = actualPerWeek(state, today, (l) => byHand(l) && !isRent(l));
  if (spent !== null) {
    const rent = rentRepeats ? [] : state.log.filter((l) => isEveryday(l) && byHand(l) && isRent(l) && l.date > addDays(today, -31) && l.date <= today);
    const perWeek = spent + (Math.max(0, add(...rent.map((l) => l.amount))) * 12) / 52;
    if (perWeek > 0) return { perWeek: toDollars(toCents(perWeek)), from: "spent" };
  }
  const planned = budgetPerWeek(state);
  return planned > 0 ? { perWeek: toDollars(toCents(planned)), from: "limits" } : null;
}

export interface Lasting {
  end: string;
  pace: Pace;
  /** The pace in whole dollars, as it's shown. */
  now: number;
  /** The first day that ends below $0. */
  runsOut: string | null;
  /** What's left on the end date, if it lasts. */
  left: number;
  /** The most a week can cost and still make it. Null if it lasts already, or if spending nothing wouldn't be enough. */
  target: number | null;
  /** How far below $0 it gets with no spending at all. */
  shortAnyway: number;
  /** Savings, investing and goals to come, which are taken off too. */
  setAside: number;
  line: number[];
  /** The same days at `target`. */
  targetLine: number[] | null;
  /** Where the line crosses $0, in days from today. */
  crossing: number | null;
  tip: string | null;
}

/** "ended" once the end date has passed, and "early" until there's a pace to go by. */
export function lasting(state: NudgeState, today: string): Lasting | "ended" | "early" {
  if (state.end < today) return "ended";
  const pace = weeklyPace(state, today);
  if (!pace) return "early";
  const end = planEnd(state, today);
  const events = upcoming(state, today);
  const net = netByDay(events, today, end);
  const lineAt = (weekly: number) => {
    let before = toCents(state.balance);
    return net.map((change, i) => {
      before += change;
      return toDollars(Math.round((before * 7 - toCents(weekly) * (i + 1)) / 7));
    });
  };
  const runway = runwayAt(state, today, pace.perWeek);
  const nothing = runwayAt(state, today, 0);
  const runsOut = runway.runOutDate;
  const target = runsOut && !nothing.runOutDate ? Math.floor(runway.safeToSpendPerWeek) : null;
  const line = lineAt(pace.perWeek);
  const day = runsOut ? daysBetween(today, runsOut) : null;
  return {
    end,
    pace,
    now: Math.max(Math.round(pace.perWeek), (target ?? -1) + 1), // $50.40 against $50.10 is still a dollar too much
    runsOut,
    left: Math.floor(runway.endingBalance),
    target,
    shortAnyway: Math.max(0, Math.ceil(-nothing.lowestBalance)),
    setAside: add(...events.filter((e) => e.kind === "saving" || e.kind === "goal").map((e) => -e.amount)),
    line,
    targetLine: target === null ? null : lineAt(target),
    crossing: day === null ? null : day === 0 ? 0 : day - 1 + line[day - 1] / (line[day - 1] - line[day]),
    tip: tipFor(state, today, pace.perWeek, runway),
  };
}

/** Needs come first, so a tip never says to cut these. */
const NEEDS = ["groceries", "gas", "health"] as const;

/** About a quarter less of the biggest thing that isn't a need, and where that leads. */
function tipFor(state: NudgeState, today: string, pace: number, runway: RunwayResult): string | null {
  if (daysBetween(today, state.end) < 14) return null;
  const isRent = rentTest(state);
  const needs = NEEDS.map((kind) => categoryOfKind(state, kind));
  const weekly = (id: string) => actualPerWeek(state, today, (l) => l.category === id);
  const [top] = state.categories
    .filter((c) => isBudget(c) && c.id !== OTHER && !needs.includes(c.id) && !isRent({ category: c.id, text: c.name }))
    .map((c) => ({ name: c.name, perWeek: weekly(c.id) ?? perWeek(c) }))
    .sort((a, b) => b.perWeek - a.perWeek);
  if (!top || top.perWeek < 10) return null;
  const cut = Math.max(5, Math.round(top.perWeek / 4 / 5) * 5);
  const after = runwayAt(state, today, Math.max(0, pace - cut));
  if (after.runOutDate && after.runOutDate === runway.runOutDate) return null;
  const name = top.name.slice(1) === top.name.slice(1).toLowerCase() ? top.name.toLowerCase() : top.name;
  return `Cut ${name} by ${money(cut)}/week → ${after.runOutDate ? `lasts until ${shortDay(after.runOutDate)}` : money(Math.floor(after.endingBalance))}`;
}

/** Room for both lines. A pace far below $0 leaves at the bottom, or it would flatten everything above. */
export function lastingChart({ line, targetLine }: Lasting, today: string): Chart & { pace: string; target: string | null } {
  const both = [...line, ...(targetLine ?? [])];
  const lowest = -Math.max(...both, 100) / 3;
  const shown = line.map((dollars) => Math.max(dollars, lowest));
  const found = chart({ line: shown, low: shown, high: targetLine ?? shown }, today);
  const points = (values: number[]) => values.map((dollars, day) => `${found.x(day).toFixed(2)},${found.y(dollars).toFixed(2)}`).join(" ");
  return { ...found, pace: points(line), target: targetLine && points(targetLine) };
}
