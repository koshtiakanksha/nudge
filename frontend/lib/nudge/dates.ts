/** Calendar helpers. Dates are "YYYY-MM-DD" strings, as in runway.ts. */
import { addDays, toDayNumber } from "../runway";

export const daysBetween = (from: string, to: string) => toDayNumber(to) - toDayNumber(from);

/** 0 for Monday to 6 for Sunday. */
export const weekday = (date: string) => (((toDayNumber(date) + 3) % 7) + 7) % 7;

export const mondayOf = (date: string) => addDays(date, -weekday(date));
export const sundayOf = (date: string) => addDays(date, 6 - weekday(date));
export const monthStart = (date: string) => `${date.slice(0, 8)}01`;
export const monthEnd = (date: string) => addDays(monthStart(addDays(monthStart(date), 31)), -1);

export const earlier = (a: string, b: string) => (a < b ? a : b);
export const later = (a: string, b: string) => (a > b ? a : b);

export function isDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  try {
    return addDays(value, 0) === value;
  } catch {
    return false;
  }
}

/** "Jan 8" */
export function shortDay(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric" });
}

/** "Saturday" */
export function dayName(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", weekday: "long" });
}

/** The first day of the two weeks a day is in. They're counted from the week Nudge was set up, so they never shift. */
export function twoWeeksOf(date: string, startedOn: string | null): string {
  const monday = mondayOf(date);
  const weeks = daysBetween(mondayOf(startedOn ?? "2000-01-03"), monday) / 7;
  return weeks % 2 === 0 ? monday : addDays(monday, -7);
}
