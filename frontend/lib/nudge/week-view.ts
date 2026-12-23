/** Wording for the This week tab. The maths lives in week.ts. */
import { dayName, earlier, daysBetween, mondayOf, shortDay, sundayOf } from "./dates";
import { add, exactMoney, money } from "./money";
import type { LogItem, NudgeState } from "./state";
import type { ThisWeek } from "./week";

export interface Hero {
  label: string;
  amount: string;
  note: string;
  over: boolean;
}

export function hero(week: ThisWeek, end: string): Hero {
  const lastDay = earlier(sundayOf(week.start), end);
  const span = week.start === lastDay ? `for ${dayName(lastDay)}` : `for ${dayName(week.start)} to ${dayName(lastDay)}`;
  const note = `of ${money(week.planned)} ${span} · ${exactMoney(week.spent)} spent`;
  // Round the cautious way: money left goes down, overspending goes up.
  return week.left < 0
    ? { label: "Over this week's plan by", amount: money(Math.ceil(-week.left)), note, over: true }
    : { label: "Left to spend this week", amount: money(Math.floor(week.left)), note, over: false };
}

export function goEasyText(easy: NonNullable<ThisWeek["goEasy"]>): string {
  const dip = `Your balance dips to ${money(Math.floor(easy.lowBalance))} on ${dayName(easy.lowDate)}`;
  const most = Math.floor(easy.amount) > 0 ? `spend ${money(Math.floor(easy.amount))} at most` : "try not to spend";
  return easy.until ? `Go easy until ${dayName(easy.until)}. ${dip}, so ${most} before then.` : `Go easy. ${dip}, so ${most} this week.`;
}

export interface Reason {
  rows: { label: string; amount: string }[];
  total: { label: string; amount: string };
  notes: string[];
}

/** The steps from money in the bank to this week's amount. Null when there's nothing to explain. */
export function reasonFor(week: ThisWeek, end: string): Reason | null {
  const r = week.reason;
  if (!r) return null;
  const by = shortDay(r.until);
  const rows = [{ label: "Your money, before this week's spending", amount: exactMoney(r.opening) }];
  if (r.moneyIn > 0) rows.push({ label: `Coming in by ${by}`, amount: `+${exactMoney(r.moneyIn)}` });
  if (r.moneyOut > 0) {
    rows.push({ label: `Bills and plans by ${by}${r.biggestBill ? ` (biggest: ${r.biggestBill})` : ""}`, amount: `−${exactMoney(r.moneyOut)}` });
  }
  if (r.cushion > 0) rows.push({ label: "Cushion you keep", amount: `−${exactMoney(r.cushion)}` });

  const left = add(r.opening, r.moneyIn, -r.moneyOut, -r.cushion);
  const total = { label: `Left for the ${r.days} ${r.days === 1 ? "day" : "days"} to ${by}`, amount: exactMoney(left) };
  if (left <= 0) return { rows, total, notes: ["There's nothing safe to spend until more money comes in."] };

  const days = daysBetween(week.start, earlier(sundayOf(week.start), end)) + 1;
  const pace = `That's about ${money(Math.floor(r.perWeek))} a week${days < 7 ? `, or ${money(week.planned)} for these ${days} ${days === 1 ? "day" : "days"}` : ""}.`;
  return { rows, total, notes: [pace, `${by} is your tightest day, so it sets the pace.`] };
}

export function matchText(unlogged: number): string {
  if (unlogged > 0.5) return `${exactMoney(unlogged)} wasn't logged. It's counted under Other.`;
  if (unlogged < -0.5) return `You have ${exactMoney(-unlogged)} more than Nudge thought. Balance updated.`;
  return "Spot on. Nothing missing.";
}

/** Newest first. Items from the same day go by when they were added. */
export function recentItems(state: NudgeState, count: number): LogItem[] {
  return state.log
    .map((item, i) => ({ item, i }))
    .sort((a, b) => b.item.date.localeCompare(a.item.date) || b.i - a.i)
    .slice(0, count)
    .map(({ item }) => item);
}

export function loggedText(item: { amount: number; date: string }, envelope: string, today: string): string {
  const day = item.date === today ? "" : ` on ${shortDay(item.date)}`;
  const lastWeek = item.date < mondayOf(today) ? ". Not counted in this week" : "";
  return `${exactMoney(item.amount)} → ${envelope}${day}${lastWeek}`;
}
