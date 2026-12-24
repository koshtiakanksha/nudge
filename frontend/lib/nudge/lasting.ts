/** "Will my money last?": the money there is today, against what's to come and what's really spent each week. */
import { addDays, type RunwayResult } from "../runway";
import { hasLimits } from "./budgets";
import { isBudget, perWeek } from "./categories";
import { compare } from "./dashboard";
import { daysBetween, shortDay } from "./dates";
import { fixedTest, fixedToCome, isFixed, repeatTest } from "./fixed";
import { actualPerWeek, budgetPerWeek, runwayAt } from "./forecast";
import { addMonths, monthOf } from "./history";
import { add, money, toCents, toDollars } from "./money";
import { chart, type Chart } from "./plan-view";
import { netByDay, planEnd, upcoming, type UpcomingEvent } from "./schedule";
import { OTHER, type LogItem, type NudgeState } from "./state";

export interface Pace {
  /** Flexible spending only. */
  perWeek: number;
  /** "limits" until there are two weeks of purchases. */
  from: "spent" | "limits";
}

/** Where flexible money goes in a week. */
export interface Share {
  id: string;
  name: string;
  perWeek: number;
  /** More than last month, and what that's against. */
  up: { amount: number; when: string } | null;
}

/** Flexible spending that doesn't repeat by itself. */
function flexibleTest(state: NudgeState, today: string): (item: LogItem) => boolean {
  const [fixed, repeats] = [fixedTest(state, today), repeatTest(state)];
  return (l) => !fixed(l) && !repeats(l);
}

/** The average week over the last four, without fixed costs. Those are dated instead, in fixedToCome. */
export function weeklyPace(state: NudgeState, today: string): Pace | null {
  const spent = actualPerWeek(state, today, flexibleTest(state, today)) ?? 0;
  if (spent > 0) return { perWeek: toDollars(toCents(spent)), from: "spent" };
  const flexible = state.categories.filter((c) => isBudget(c) && !isFixed(state, c, today));
  // One limit for everything has to cover the fixed costs first.
  const fixedPerWeek = () => {
    const nextMonth = fixedToCome({ ...state, end: addDays(today, 30) }, today);
    return (add(...nextMonth.map((e) => -e.amount)) * 12) / 52;
  };
  const planned = state.budget && !hasLimits(state) ? budgetPerWeek(state) - fixedPerWeek() : flexible.reduce((sum, c) => sum + perWeek(c), 0);
  return planned > 0 ? { perWeek: toDollars(toCents(planned)), from: "limits" } : null;
}

const SETTLED = 7; // days into a month before it's compared, as one early trip would look like a rise

/** What went up most since last month comes first, then the biggest. Other is last, as there's nothing to name. */
export function shares(state: NudgeState, today: string, pace: Pace): Share[] {
  const isFlexible = flexibleTest(state, today);
  const month = monthOf(today);
  const compared = compare(state, Number(today.slice(8)) >= SETTLED ? month : addMonths(month, -1), today);
  return state.categories
    .filter((c) => isBudget(c) && !isFixed(state, c, today))
    .map((c): Share => {
      const change = compared ? add(compared.now.byCategory[c.id] ?? 0, -(compared.before.byCategory[c.id] ?? 0)) : 0;
      return {
        id: c.id,
        name: c.name,
        perWeek: pace.from === "spent" ? actualPerWeek(state, today, (l) => l.category === c.id && isFlexible(l)) ?? 0 : perWeek(c),
        up: change >= 1 ? { amount: change, when: compared!.when } : null,
      };
    })
    .filter((c) => c.perWeek >= 1)
    .sort((a, b) => Number(a.id === OTHER) - Number(b.id === OTHER) || (b.up?.amount ?? 0) - (a.up?.amount ?? 0) || b.perWeek - a.perWeek);
}

export interface Cut extends Share {
  less: number;
}

/** Where to spend less, adding up to `amount`. Up to half of each, in order, and only more if that isn't enough. */
export function cutsFor(list: Share[], amount: number): Cut[] {
  let rest = amount;
  const cuts = list.map((share) => ({ ...share, less: 0 }));
  for (const most of [0.5, 1]) {
    for (const cut of cuts) {
      const more = Math.min(rest, Math.max(0, Math.floor(cut.perWeek * most) - cut.less));
      cut.less += more;
      rest -= more;
    }
  }
  // What's left is cents lost to whole dollars, or was spent in a category that's gone.
  return rest > cuts.length ? [] : cuts.map((cut, i) => (i === 0 ? { ...cut, less: cut.less + rest } : cut)).filter((cut) => cut.less > 0);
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
  /** Where that comes from: flexible categories only. */
  cuts: Cut[];
  /** Fixed costs, by name. They're counted, and never cut. */
  fixed: string[];
  /** How far below $0 it gets with nothing but fixed costs. */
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
  const events = [...upcoming(state, today), ...fixedToCome(state, today)];
  const net = netByDay(events, today, end);
  const lineAt = (weekly: number) => {
    let before = toCents(state.balance);
    return net.map((change, i) => {
      before += change;
      return toDollars(Math.round((before * 7 - toCents(weekly) * (i + 1)) / 7));
    });
  };
  const runway = runwayAt(state, today, pace.perWeek, events);
  const nothing = runwayAt(state, today, 0, events);
  const runsOut = runway.runOutDate;
  const target = runsOut && !nothing.runOutDate ? Math.floor(runway.safeToSpendPerWeek) : null;
  const now = Math.max(Math.round(pace.perWeek), (target ?? -1) + 1); // $50.40 against $50.10 is still a dollar too much
  const flexible = shares(state, today, pace);
  const line = lineAt(pace.perWeek);
  const day = runsOut ? daysBetween(today, runsOut) : null;
  return {
    end,
    pace,
    now,
    runsOut,
    left: Math.floor(runway.endingBalance),
    target,
    cuts: target === null ? [] : cutsFor(flexible, now - target),
    fixed: fixedNames(events),
    shortAnyway: Math.max(0, Math.ceil(-nothing.lowestBalance)),
    setAside: add(...events.filter((e) => e.kind === "saving" || e.kind === "goal").map((e) => -e.amount)),
    line,
    targetLine: target === null ? null : lineAt(target),
    crossing: day === null ? null : day === 0 ? 0 : day - 1 + line[day - 1] / (line[day - 1] - line[day]),
    tip: target === null ? tipFor(state, today, pace.perWeek, runway, flexible, events) : null, // the cuts say it already
  };
}

/** Biggest first. */
function fixedNames(events: UpcomingEvent[]): string[] {
  const totals = new Map<string, number>();
  for (const { name, amount, kind } of events) if (kind === "bill") totals.set(name, (totals.get(name) ?? 0) - amount);
  return Array.from(totals).sort((a, b) => b[1] - a[1]).map(([name]) => name);
}

/** About a quarter less of the flexible category that went up most, and where that leads. */
function tipFor(state: NudgeState, today: string, pace: number, runway: RunwayResult, flexible: Share[], events: UpcomingEvent[]): string | null {
  if (daysBetween(today, state.end) < 14) return null;
  const top = flexible.find((c) => c.id !== OTHER && c.perWeek >= 10);
  if (!top) return null;
  const cut = Math.max(5, Math.round(top.perWeek / 4 / 5) * 5);
  const after = runwayAt(state, today, Math.max(0, pace - cut), events);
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
