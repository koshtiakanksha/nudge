/**
 * "Will my money last the semester?", computed in the browser.
 *
 * Same rules as backend/app/services/runway_service.py. Both versions run
 * the cases in shared/runway-cases.json, so change them together.
 *
 * Dates are "YYYY-MM-DD" strings and are handled as whole day numbers, so
 * time zones and clock changes can't move them.
 */

export interface CashEvent {
  date: string;
  amount: number; // positive for income and bills alike
}

export interface RepeatingEvent {
  amount: number;
  frequency: "weekly" | "biweekly" | "monthly";
  /** Nothing happens before this. Required for weekly and biweekly; may be in the past. */
  firstDate?: string;
  /** Required for monthly. Uses the last day of months that are too short. */
  dayOfMonth?: number;
}

export interface RunwayInputs {
  startDate: string;
  endDate: string;
  moneyNow: number;
  incomeEvents: CashEvent[];
  bills: CashEvent[];
  weeklySpending: number;
  buffer?: number;
}

export interface RunwayResult {
  runOutDate: string | null; // first day that ends below $0
  surplus: number | null; // null if it ever runs out
  endingBalance: number;
  lowestBalance: number;
  lowestBalanceDate: string; // earliest, if tied
  safeToSpendPerWeek: number;
}

const MS_PER_DAY = 86_400_000;

export function toDayNumber(date: string): number {
  const day = Date.parse(`${date}T00:00:00Z`) / MS_PER_DAY;
  if (!Number.isInteger(day)) throw new Error(`Invalid date: ${date}`);
  return day;
}

export function fromDayNumber(day: number): string {
  return new Date(day * MS_PER_DAY).toISOString().slice(0, 10);
}

export function addDays(date: string, days: number): string {
  return fromDayNumber(toDayNumber(date) + days);
}

function toCents(value: number, label: string, allowNegative = false): number {
  if (!Number.isFinite(value) || (value < 0 && !allowNegative)) throw new Error(`Invalid ${label}`);
  return Math.round(value * 100);
}

function checkRange(startDate: string, endDate: string): [number, number] {
  const start = toDayNumber(startDate);
  const end = toDayNumber(endDate);
  if (end < start) throw new Error("endDate cannot be before startDate");
  return [start, end];
}

function monthlyDays(dayOfMonth: number, start: number, end: number): number[] {
  const days: number[] = [];
  const first = new Date(start * MS_PER_DAY);
  let year = first.getUTCFullYear();
  let month = first.getUTCMonth();
  while (Date.UTC(year, month, 1) / MS_PER_DAY <= end) {
    const lastOfMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    const day = Date.UTC(year, month, Math.min(dayOfMonth, lastOfMonth)) / MS_PER_DAY;
    if (day >= start && day <= end) days.push(day);
    month += 1;
    if (month === 12) {
      month = 0;
      year += 1;
    }
  }
  return days;
}

function occurrences(event: RepeatingEvent, start: number, end: number): number[] {
  const first = event.firstDate === undefined ? undefined : toDayNumber(event.firstDate);

  if (event.frequency === "monthly") {
    const day = event.dayOfMonth;
    if (day === undefined || !Number.isInteger(day) || day < 1 || day > 31) {
      throw new Error("Monthly events need a dayOfMonth from 1 to 31");
    }
    return monthlyDays(day, Math.max(start, first ?? start), end);
  }

  if (first === undefined) throw new Error(`${event.frequency} events need a firstDate`);
  const interval = event.frequency === "weekly" ? 7 : 14;
  const skipped = Math.max(Math.ceil((start - first) / interval), 0);
  const days: number[] = [];
  for (let day = first + skipped * interval; day <= end; day += interval) days.push(day);
  return days;
}

/** Turn repeating events into dated ones, in date order, both ends included. */
export function expandRepeatingEvents(events: RepeatingEvent[], startDate: string, endDate: string): CashEvent[] {
  const [start, end] = checkRange(startDate, endDate);
  return events
    .flatMap((event) => {
      toCents(event.amount, "event amount");
      return occurrences(event, start, end).map((day) => ({ day, amount: event.amount }));
    })
    .sort((a, b) => a.day - b.day)
    .map(({ day, amount }) => ({ date: fromDayNumber(day), amount }));
}

export function computeRunway(inputs: RunwayInputs): RunwayResult {
  const [start, end] = checkRange(inputs.startDate, inputs.endDate);
  const weeklyCents = toCents(inputs.weeklySpending, "weekly spending");
  const reserve = toCents(inputs.buffer ?? 0, "buffer");

  const netByDay = new Map<number, number>();
  const add = (event: CashEvent, sign: 1 | -1) => {
    const day = toDayNumber(event.date);
    netByDay.set(day, (netByDay.get(day) ?? 0) + sign * toCents(event.amount, "event amount"));
  };
  inputs.incomeEvents.forEach((event) => add(event, 1));
  inputs.bills.forEach((event) => add(event, -1));

  let beforeSpending = toCents(inputs.moneyNow, "money now", true);
  let balance = 0;
  let runOutDay: number | null = null;
  let lowest = Infinity;
  let lowestDay = start;
  let weeklyLimit = Infinity;

  for (let day = start; day <= end; day++) {
    const daysElapsed = day - start + 1;
    beforeSpending += netByDay.get(day) ?? 0;
    // Everything stays in whole numbers until this division. Sevenths of a
    // cent never land exactly on half a cent, so rounding can't be ambiguous.
    balance = Math.round((beforeSpending * 7 - weeklyCents * daysElapsed) / 7);
    if (balance < 0 && runOutDay === null) runOutDay = day;
    if (balance < lowest) {
      lowest = balance;
      lowestDay = day;
    }
    weeklyLimit = Math.min(weeklyLimit, ((beforeSpending - reserve) * 7) / daysElapsed);
  }

  const dollars = (cents: number) => cents / 100 + 0; // + 0 turns -0 into 0
  return {
    runOutDate: runOutDay === null ? null : fromDayNumber(runOutDay),
    surplus: runOutDay === null ? dollars(balance) : null,
    endingBalance: dollars(balance),
    lowestBalance: dollars(lowest),
    lowestBalanceDate: fromDayNumber(lowestDay),
    // Round down: rounding up could suggest an amount that doesn't fit.
    safeToSpendPerWeek: dollars(Math.floor(Math.max(weeklyLimit, 0))),
  };
}
