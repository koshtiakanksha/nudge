/** "Left to spend this week" and the week-by-week plan. */
import { addDays } from "../runway";
import { daysBetween, earlier, later, mondayOf, sundayOf } from "./dates";
import { add, toCents, toDollars } from "./money";
import { netByDay, planEnd, upcoming, type UpcomingEvent } from "./schedule";
import { isEveryday, type NudgeState, type WeekRecord } from "./state";

/** Everyday spending between two days, both included. Planned items and extra income aren't part of it. */
export function spentBetween(state: NudgeState, from: string, to: string): number {
  return add(...state.log.filter((l) => isEveryday(l) && l.date >= from && l.date <= to).map((l) => l.amount));
}

export interface PlannedWeek {
  start: string;
  end: string;
  days: number;
  amount: number;
  perWeek: number;
  /** The day that sets this week's pace. */
  limitedBy: string;
  /** How far that day falls short of the cushion with no spending at all. */
  shortBy: number;
  events: UpcomingEvent[];
}

interface WeeksInput {
  from: string;
  end: string;
  opening: number;
  cushion: number;
  events: UpcomingEvent[];
}

/**
 * Gives each week, Monday to Sunday, the most it can have without the end of
 * that week or any later day dropping below the cushion. Tight days inside a
 * week don't lower its amount; goEasy points them out instead.
 */
export function planWeeks({ from, end, opening, cushion, events }: WeeksInput): PlannedWeek[] {
  const net = netByDay(events, from, end);
  const weeks: PlannedWeek[] = [];
  let spare = toCents(opening) - toCents(cushion);
  let first = 0;
  while (first < net.length) {
    const start = addDays(from, first);
    const weekEnd = earlier(sundayOf(start), end);
    const last = daysBetween(from, weekEnd);

    let available = spare;
    let perDay = Infinity;
    let limit = last;
    let limitAvailable = 0;
    for (let day = first; day < net.length; day++) {
      available += net[day];
      if (day >= last && available / (day - first + 1) < perDay) {
        perDay = available / (day - first + 1);
        limit = day;
        limitAvailable = available;
      }
    }

    const days = last - first + 1;
    // Multiply before dividing, so $70 over 7 days is exactly $70.
    const amount = Math.floor((Math.max(0, limitAvailable) * days) / (limit - first + 1));
    weeks.push({
      start,
      end: weekEnd,
      days,
      amount: toDollars(amount),
      perWeek: toDollars(Math.floor((Math.max(0, limitAvailable) * 7) / (limit - first + 1))),
      limitedBy: addDays(from, limit),
      shortBy: toDollars(Math.max(0, -limitAvailable)),
      events: events.filter((e) => e.date >= start && e.date <= weekEnd),
    });
    for (let day = first; day <= last; day++) spare += net[day];
    spare -= amount;
    first = last + 1;
  }
  return weeks;
}

/**
 * Works out this week's amount as if from the start of the week: money already
 * spent is added back first, so overspending can't lower the target and hide.
 */
export function computeWeek(state: NudgeState, today: string): WeekRecord {
  const monday = mondayOf(today);
  const start = earlier(later(monday, state.startedOn ?? today), today);
  const opening = add(state.balance, spentBetween(state, start, today));
  const events = upcoming(state, today);
  const [week] = planWeeks({ from: start, end: planEnd(state, today), opening, cushion: state.cushion, events });
  if (!week || state.end < today) return { monday, start, amount: 0, reason: null };

  const counted = events.filter((e) => e.date <= week.limitedBy);
  const out = counted.filter((e) => e.amount < 0);
  const biggest = out.reduce<UpcomingEvent | null>((top, e) => (top && top.amount <= e.amount ? top : e), null);
  return {
    monday,
    start,
    amount: Math.floor(week.amount),
    reason: {
      opening,
      moneyIn: add(...counted.filter((e) => e.amount > 0).map((e) => e.amount)),
      moneyOut: add(...out.map((e) => -e.amount)),
      biggestBill: biggest?.name ?? null,
      cushion: state.cushion,
      until: week.limitedBy,
      days: daysBetween(start, week.limitedBy) + 1,
      perWeek: week.perWeek,
    },
  };
}

/** Sets this week's amount if the week is new. Otherwise it stays as it was. */
export function ensureWeek(state: NudgeState, today: string): NudgeState {
  return state.week?.monday === mondayOf(today) ? state : { ...state, week: computeWeek(state, today) };
}

/** Sets it again after the plan itself changes, such as a new bill. */
export const replanWeek = (state: NudgeState, today: string): NudgeState => ({ ...state, week: computeWeek(state, today) });

export interface GoEasy {
  /** Most that can be spent before then. */
  amount: number;
  /** When there's enough again, or null if not this week. */
  until: string | null;
  /** The low point if nothing at all is spent. */
  lowDate: string;
  lowBalance: number;
}

/** Warns when what's left for the week isn't all available yet, such as rent Friday and pay Saturday. */
export function goEasy(input: WeeksInput & { left: number }): GoEasy | null {
  const weekEnd = earlier(sundayOf(input.from), input.end);
  let balance = toCents(input.opening);
  const balances = netByDay(input.events, input.from, weekEnd).map((net) => (balance += net));
  const want = toCents(input.left);
  const cushion = toCents(input.cushion);
  if (want <= 0 || balances.every((b) => b - cushion >= want)) return null;

  const low = Math.min(...balances);
  let lastTight = balances.length - 1;
  while (balances[lastTight] - cushion >= want) lastTight--;
  return {
    amount: toDollars(Math.max(0, low - cushion)),
    until: lastTight === balances.length - 1 ? null : addDays(input.from, lastTight + 1),
    lowDate: addDays(input.from, balances.indexOf(low)),
    lowBalance: toDollars(low),
  };
}

export interface ThisWeek {
  planned: number;
  spent: number;
  /** Negative when over. */
  left: number;
  start: string;
  reason: WeekRecord["reason"];
  goEasy: GoEasy | null;
}

export function thisWeek(state: NudgeState, today: string): ThisWeek {
  const week = ensureWeek(state, today).week!;
  const spent = spentBetween(state, week.start, today);
  const left = add(week.amount, -spent);
  const easy = goEasy({
    from: today, end: planEnd(state, today), opening: state.balance, cushion: state.cushion, events: upcoming(state, today), left,
  });
  return { planned: week.amount, spent, left, start: week.start, reason: week.reason, goEasy: easy };
}

/** The weeks after this one, assuming the rest of this week's money gets spent. */
export function laterWeeks(state: NudgeState, today: string): PlannedWeek[] {
  const nextMonday = addDays(mondayOf(today), 7);
  const events = upcoming(state, today);
  const beforeThen = events.filter((e) => e.date < nextMonday).map((e) => e.amount);
  const opening = add(state.balance, ...beforeThen, -Math.max(0, thisWeek(state, today).left));
  return planWeeks({ from: nextMonday, end: planEnd(state, today), opening, cushion: state.cushion, events });
}
