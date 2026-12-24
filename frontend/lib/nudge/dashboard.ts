/** The numbers on Insights, for one month or a whole year. A period is "YYYY-MM" or "YYYY". */
import { addDays } from "../runway";
import { activeCategories, isAutomatic, isBudget, perWeek } from "./categories";
import { dayName, daysBetween, earlier, monthEnd, shortDay, weekday } from "./dates";
import { actualPerWeek, AVERAGE_SURPRISE, forecast, paceKnown, runwayAt, type Forecast } from "./forecast";
import { addMonths, monthOf, monthSpending, type MonthSpending } from "./history";
import { goalFor, investing } from "./invest";
import { add, money } from "./money";
import { capital, GOALS, partsOf, shortMonth, type Part } from "./month-view";
import { UNNAMED } from "./quick-add";
import { planEnd } from "./schedule";
import { OTHER, type LogItem, type NudgeState } from "./state";
import { BUILT_IN, categoryOfKind, squash } from "./stores";

export const isYear = (period: string) => period.length === 4;
const monthsIn = (period: string) => (isYear(period) ? Array.from({ length: 12 }, (_, i) => addMonths(`${period}-01`, i)) : [period]);

// --- Totals and changes -------------------------------------------------------------

export type Totals = Pick<MonthSpending, "earned" | "spent" | "invested" | "saved" | "goals" | "byCategory"> & { months: number };

/** What's left over only counts months with known income, or it would look worse than it was. */
function sum(list: MonthSpending[]): Totals {
  const filled = list.filter((m) => m.source);
  const known = filled.filter((m) => m.earned !== null);
  const byCategory: Record<string, number> = {};
  for (const m of filled) for (const [id, amount] of Object.entries(m.byCategory)) byCategory[id] = add(byCategory[id] ?? 0, amount);
  return {
    months: filled.length,
    earned: known.length > 0 ? add(...known.map((m) => m.earned!)) : null,
    saved: known.length > 0 ? add(...known.map((m) => m.saved!)) : null,
    spent: add(...filled.map((m) => m.spent)),
    invested: add(...filled.map((m) => m.invested)),
    goals: add(...filled.map((m) => m.goals)),
    byCategory,
  };
}

export const totalsOf = (state: NudgeState, period: string): Totals => sum(monthsIn(period).map((m) => monthSpending(state, m)));

export interface Comparison {
  now: Totals;
  before: Totals;
  /** "in November", "by Dec 6" or "in the same months of 2026" */
  when: string;
}

/**
 * The period against the one before it. A month that's still going is compared
 * with the same days, and a year with the months that both years have. Null if
 * that can't be done.
 */
export function compare(state: NudgeState, period: string, today: string): Comparison | null {
  const back = isYear(period) ? -12 : -1;
  const now: MonthSpending[] = [];
  const before: MonthSpending[] = [];
  let when = isYear(period) ? `in the same months of ${Number(period) - 1}` : `in ${shortMonth(addMonths(period, back))}`;
  for (const month of monthsIn(period)) {
    const last = addMonths(month, back);
    const current = monthSpending(state, month);
    let then = monthSpending(state, last);
    if (month === monthOf(today)) {
      if (then.source === "typed" || current.source === "typed") continue; // a total has no days
      const lastDay = earlier(`${last}-${today.slice(8)}`, monthEnd(`${last}-01`));
      then = monthSpending({ ...state, log: state.log.filter((l) => l.date <= lastDay) }, last);
      if (!isYear(period)) when = `by ${shortDay(lastDay)}`;
    }
    if (!current.source || !then.source) continue;
    now.push(current);
    before.push(then);
  }
  return now.length > 0 ? { now: sum(now), before: sum(before), when } : null;
}

// --- Cards --------------------------------------------------------------------------

export interface CardText {
  name: string;
  value: string;
  note?: string;
  tone?: "good" | "bad";
}

function leftOver(totals: Totals, comparison: Comparison | null): CardText | null {
  if (totals.saved === null) return null;
  const card: CardText = totals.saved < 0 ? { name: "Short", value: money(-totals.saved) } : { name: "Left over", value: money(totals.saved) };
  const now = comparison?.now.saved ?? null;
  const before = comparison?.before.saved ?? null;
  if (now === null || before === null) return card;
  const change = add(now, -before);
  if (Math.abs(change) < 1) return { ...card, note: `About the same as ${comparison!.when}` };
  // "More" would be unclear when it's an amount that's missing.
  const word = now < 0 || before < 0 ? (change > 0 ? "better" : "worse") : change > 0 ? "more" : "less";
  return { ...card, note: `${money(Math.abs(change))} ${word} than ${comparison!.when}`, tone: change > 0 ? "good" : "bad" };
}

/** Days that have happened, in months with anything in them. */
function daysSoFar(state: NudgeState, period: string, today: string): number {
  const months = monthsIn(period).filter((m) => m <= monthOf(today) && monthSpending(state, m).source);
  return months.reduce((days, m) => days + Number((m === monthOf(today) ? today : monthEnd(`${m}-01`)).slice(8)), 0);
}

function investedNote(state: NudgeState, period: string, today: string): string | undefined {
  const now = monthOf(today);
  const at = earlier(isYear(period) ? `${period}-12` : period, now);
  const { goal, waiting, left } = investing(state, at);
  // Once a month is over, what was left of its goal is waiting too.
  const skipped = at === now ? waiting : add(waiting, left);
  if (skipped > 0) return at === now ? `${money(skipped)} waiting to invest` : `${money(skipped)} was waiting after ${shortMonth(at)}`;
  if (goal <= 0) return undefined;
  return left > 0 ? `${money(left)} left of this month's goal` : "Goal reached";
}

/** Only the cards that have something to say. None for an empty month or year. */
export function cards(state: NudgeState, period: string, today: string, comparison: Comparison | null): CardText[] {
  const totals = totalsOf(state, period);
  if (totals.months === 0) return [];
  const note = investedNote(state, period, today);
  return [
    leftOver(totals, comparison),
    totals.spent !== 0 ? { name: "Spent", value: money(totals.spent), note: `${money(totals.spent / daysSoFar(state, period, today))} a day on average` } : null,
    totals.invested !== 0 || note ? { name: "Invested", value: money(totals.invested), note } : null,
  ].filter((card): card is CardText => card !== null);
}

// --- Where it went --------------------------------------------------------------------

export interface Slice extends Part {
  /** Dollars more or less than before. "new" if there was nothing before, null if it can't be compared. */
  change: number | "new" | null;
}

export function slices(state: NudgeState, period: string, comparison: Comparison | null): Slice[] {
  const amount = (totals: Totals, ids: string[]) => add(...ids.map((id) => (id === GOALS ? totals.goals : totals.byCategory[id] ?? 0)));
  return partsOf(state, totalsOf(state, period)).map((part) => {
    if (!comparison) return { ...part, change: null };
    const now = amount(comparison.now, part.ids);
    const before = amount(comparison.before, part.ids);
    return { ...part, change: before > 0 ? add(now, -before) : now > 0 ? "new" : null };
  });
}

// --- Places and days --------------------------------------------------------------------

const RENT = /\b(rent|mortgage)$/i;
const HOUSING = /\b(rent|mortgage|housing)\b/i;

/** Rent and repeating payments aren't somewhere you went, or a day you chose. That's also true when one was added by hand. */
function purchases(state: NudgeState, period: string): LogItem[] {
  const repeats = new Set(activeCategories(state).filter((c) => isAutomatic(c) && c.per !== "once").map((c) => squash(c.name)));
  const housing = new Set(state.categories.filter((c) => c.type === "spending" && HOUSING.test(c.name)).map((c) => c.id));
  return state.log.filter((l) => l.kind === undefined && l.date.startsWith(period) && !housing.has(l.category) && !RENT.test(l.text.trim()) && !repeats.has(squash(l.text)));
}

export interface Place {
  name: string;
  amount: number;
  visits: number;
}

/** The three stores that got the most. Spellings of one store count together, and money back comes off. */
export function topPlaces(state: NudgeState, period: string): Place[] {
  const places = new Map<string, Place>();
  for (const { text, amount } of purchases(state, period)) {
    const typed = squash(text);
    if (text === UNNAMED || !typed) continue;
    const key = squash(BUILT_IN.get(typed)?.name ?? text);
    const place = places.get(key) ?? { name: capital(text), amount: 0, visits: 0 };
    places.set(key, { ...place, amount: add(place.amount, amount), visits: place.visits + (amount > 0 ? 1 : 0) });
  }
  return Array.from(places.values()).filter((p) => p.amount > 0 && p.visits > 0).sort((a, b) => b.amount - a.amount).slice(0, 3);
}

export interface HeatCell {
  id: string;
  /** The day of the month, or nothing on the year's grid. */
  text: string;
  /** "Sat, Jan 9: $42" */
  label: string;
  /** 0 for nothing, then 1 to 4 for more. Null if it hasn't happened yet. */
  level: number | null;
}
export interface HeatRow {
  /** Months of the year only. */
  name?: string;
  cells: (HeatCell | null)[];
}

const LEVELS = 4;
/** By rank, so that one big purchase doesn't make every other day look the same. */
const levelIn = (all: number[], amount: number) => (amount <= 0 ? 0 : Math.ceil((LEVELS * all.filter((a) => a > 0 && a <= amount).length) / all.filter((a) => a > 0).length));

function spentByDay(state: NudgeState, period: string): Map<string, number> {
  const days = new Map<string, number>();
  for (const l of purchases(state, period)) days.set(l.date, add(days.get(l.date) ?? 0, l.amount));
  return days;
}

const daysIn = (month: string, until: string) => {
  const last = earlier(monthEnd(`${month}-01`), until);
  return Array.from({ length: Math.max(0, daysBetween(`${month}-01`, last) + 1) }, (_, i) => addDays(`${month}-01`, i));
};

/** A month as a calendar, or a year as months by weekday. Weeks start on Monday, like weekly budgets. Empty without purchases. */
export function heat(state: NudgeState, period: string, today: string): HeatRow[] {
  const spent = spentByDay(state, period);
  if (spent.size === 0) return [];
  if (!isYear(period)) {
    const amounts = Array.from(spent.values());
    const days = daysIn(period, "9999-12-31").map((date): HeatCell => {
      const amount = Math.max(0, spent.get(date) ?? 0);
      return { id: date, text: String(Number(date.slice(8))), label: `${dayName(date).slice(0, 3)}, ${shortDay(date)}: ${date > today ? "not here yet" : money(amount)}`, level: date > today ? null : levelIn(amounts, amount) };
    });
    const cells = [...Array<null>(weekday(`${period}-01`)).fill(null), ...days];
    while (cells.length % 7) cells.push(null);
    return Array.from({ length: cells.length / 7 }, (_, i) => ({ cells: cells.slice(i * 7, i * 7 + 7) }));
  }
  const months = monthsIn(period).filter((m) => Array.from(spent.keys()).some((d) => monthOf(d) === m));
  const averages = months.map((month) => averageByWeekday(spent, daysIn(month, today)));
  return months.map((month, i) => ({
    name: shortDay(`${month}-01`).split(" ")[0],
    cells: averages[i].map((average, day) => (average === null ? null : { id: `${month} ${day}`, text: "", label: `${DAYS[day]}s in ${shortMonth(month)}: ${money(average)} on average`, level: levelIn(averages.flat().filter((a): a is number => a !== null), average) })),
  }));
}

const DAYS = Array.from({ length: 7 }, (_, i) => dayName(addDays("2027-01-04", i)));

/** Null for a weekday that isn't in the list. */
const averageByWeekday = (spent: Map<string, number>, dates: string[]) =>
  DAYS.map((_, day) => {
    const own = dates.filter((d) => weekday(d) === day);
    return own.length === 0 ? null : Math.max(0, add(...own.map((d) => spent.get(d) ?? 0))) / own.length;
  });

const MIN_PURCHASES = 6;
const STANDS_OUT = 1.5;

/** One line about the week, or null if no day stands out. A day only stands out if it happened more than once and is well above the others. */
export function bigDay(state: NudgeState, period: string, today: string): string | null {
  const bought = purchases(state, period).filter((l) => l.amount > 0);
  if (bought.length < MIN_PURCHASES) return null;
  const spent = spentByDay(state, period);
  const months = monthsIn(period).filter((m) => bought.some((l) => monthOf(l.date) === m));
  // Nothing was logged before the first purchase, so those days would only water it down.
  const first = bought.reduce((a, l) => earlier(a, l.date), today);
  const dates = months.flatMap((m) => daysIn(m, today)).filter((d) => d >= first);
  const averages = averageByWeekday(spent, dates);
  const top = averages.reduce<number>((a, amount, day) => ((amount ?? 0) > (averages[a] ?? 0) ? day : a), 0);
  const others = dates.filter((d) => weekday(d) !== top);
  const rest = others.length > 0 ? Math.max(0, add(...others.map((d) => spent.get(d) ?? 0))) / others.length : 0;
  const times = dates.filter((d) => weekday(d) === top && (spent.get(d) ?? 0) > 0).length;
  if (times < 2 || averages[top]! < rest * STANDS_OUT) return null;
  return `${DAYS[top]}s are your big days: ${money(averages[top]!)} on average, ${money(rest)} on other days.`;
}

// --- Investing ----------------------------------------------------------------------------

export interface YearInvesting {
  invested: number;
  /** Every month's goal added up, with the current one for months still to come. 0 without one. */
  goal: number;
  /** Null for a year that's over. */
  waiting: number | null;
  /** The month the goal started, if that wasn't January. */
  since: string | null;
}

export function yearInvesting(state: NudgeState, year: string, today: string): YearInvesting {
  const goals = monthsIn(year).map((m) => goalFor(state, m));
  const start = goals.findIndex((g) => g > 0);
  return {
    invested: totalsOf(state, year).invested,
    goal: add(...goals),
    waiting: today.startsWith(year) ? investing(state, monthOf(today)).waiting : null,
    since: start > 0 ? shortMonth(addMonths(`${year}-01`, start)) : null,
  };
}

// --- Forecast --------------------------------------------------------------------------------

export type Outlook = { forecast: null; text: string } | { forecast: Forecast; label: string; value: string; tip: string | null };

/** Null until there's a pace to go by. */
export function outlook(state: NudgeState, today: string): Outlook | null {
  if (state.end < today) return { forecast: null, text: `Your plan ended on ${shortDay(state.end)}. Pick a new date in Settings.` };
  if (!paceKnown(state, today)) return null;
  const found = forecast(state, today)!;
  const { runOutDate, endingBalance } = found.runway;
  const tip = tipFor(state, today, found);
  return runOutDate
    ? { forecast: found, label: "At this pace, money runs out around", value: shortDay(runOutDate), tip }
    : { forecast: found, label: `By ${shortDay(planEnd(state, today))}, at this pace:`, value: money(Math.floor(endingBalance)), tip };
}

/** Needs come first, so a tip never says to cut these. */
const NEEDS = ["groceries", "gas", "health"] as const;

/** About a quarter less of the biggest thing that isn't a need, and where that leads. */
function tipFor(state: NudgeState, today: string, { usualPerWeek, runway }: Forecast): string | null {
  if (daysBetween(today, state.end) < 14) return null;
  const needs = NEEDS.map((kind) => categoryOfKind(state, kind));
  const weekly = (id: string) => actualPerWeek(state, today, (l: LogItem) => l.category === id);
  const [top] = state.categories
    .filter((c) => isBudget(c) && c.id !== OTHER && !needs.includes(c.id))
    .map((c) => ({ name: c.name, perWeek: weekly(c.id) ?? perWeek(c) }))
    .sort((a, b) => b.perWeek - a.perWeek);
  if (!top || top.perWeek < 10) return null;
  const cut = Math.max(5, Math.round(top.perWeek / 4 / 5) * 5);
  const after = runwayAt(state, today, Math.max(0, usualPerWeek + AVERAGE_SURPRISE - cut));
  if (after.runOutDate && after.runOutDate === runway.runOutDate) return null;
  const name = top.name.slice(1) === top.name.slice(1).toLowerCase() ? top.name.toLowerCase() : top.name;
  return `Cut ${name} by ${money(cut)}/week → ${after.runOutDate ? `lasts until ${shortDay(after.runOutDate)}` : money(Math.floor(after.endingBalance))}`;
}
