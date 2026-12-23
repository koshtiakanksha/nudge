/** Shared by the income and category forms: what a one-time date means. */
import { isDate, shortDay } from "@/lib/nudge/dates";
import { monthName, monthOf } from "@/lib/nudge/history";
import { addDays } from "@/lib/runway";

const MAX_DAYS = 731;
export const lastDay = (today: string) => addDays(today, MAX_DAYS);
/** One-time items can be in the past. Everything else starts tomorrow. */
export const firstDay = (today: string, once: boolean) => addDays(today, once ? -MAX_DAYS : 1);

export const inRange = (date: string, today: string, once: boolean) => isDate(date) && date >= firstDay(today, once) && date <= lastDay(today);

export function oneTimeNote(date: string, today: string, end: string): string {
  if (!inRange(date, today, true)) return "A future date goes in your plan. A past one only goes in History.";
  if (date < today) return `Only goes in ${monthName(monthOf(date))} in History. Your balance stays the same.`;
  if (date === today) return "Changes your balance now.";
  return date > end ? `Your plan ends on ${shortDay(end)}, so it isn't counted yet.` : `Counted in your plan on ${shortDay(date)}, then changes your balance by itself.`;
}

export function oneTimeAdded(name: string, date: string, today: string): string {
  if (date < today) return `Added ${name} to ${monthName(monthOf(date))} in History.`;
  return date === today ? `Added ${name}. Your balance is updated.` : `Added ${name} for ${shortDay(date)}.`;
}
