/** Wording for the This week tab. The maths lives in week.ts. */
import { dayName, earlier, daysBetween, mondayOf, shortDay, sundayOf } from "./dates";
import { budgetPerWeek } from "./forecast";
import { add, exactMoney, money } from "./money";
import type { LogItem, NudgeState } from "./state";
import { spentBetween, type ThisWeek } from "./week";

export interface Hero {
  label: string;
  amount: string;
  note: string;
  /** How the safe maximum compares. */
  safe: string;
  /** Over the budget, or the budget is more than is safe. */
  warn: boolean;
}

/** What's left of the week's budget. Monthly categories count for a week's share. */
export function budgetWeek(state: NudgeState, today: string): { budget: number; spent: number; left: number } {
  const budget = add(budgetPerWeek(state));
  const spent = spentBetween(state, mondayOf(today), today);
  return { budget, spent, left: add(budget, -spent) };
}

/** The week's budget leads. The most that's safe to spend goes under it. */
export function hero(state: NudgeState, week: ThisWeek, today: string): Hero {
  const { budget, spent, left } = budgetWeek(state, today);
  // Round the cautious way: money left goes down, overspending goes up.
  const mine = Math.floor(left);
  const most = Math.max(0, Math.floor(week.left));
  const over = left < 0;
  const keep = state.cushion > 0 ? "keep your cushion" : "not run out";
  let safe = `You could go up to ${money(most)} and still ${keep}.`;
  if (most === 0) safe = `Nothing more is safe to spend this week if you want to ${keep}.`;
  else if (over) safe = `You could spend ${money(most)} more and still ${keep}.`;
  else if (most < mine) safe = `That's more than your plan allows. Spend ${money(most)} at most to ${keep}.`;
  return {
    label: over ? "Over your budget by" : "Left to spend this week",
    amount: money(over ? Math.ceil(-left) : mine),
    note: `of ${money(Math.floor(budget))} budget · ${spent < 0 ? `${exactMoney(-spent)} put back` : `${exactMoney(spent)} spent`}`,
    safe,
    warn: over || most < mine || most === 0,
  };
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

/** The steps from money in the bank to the safe maximum. Null when there's nothing to explain. */
export function reasonFor(week: ThisWeek, end: string): Reason | null {
  const r = week.reason;
  if (!r) return null;
  const by = shortDay(r.until);
  const rows = [{ label: "Your money, before this week's spending", amount: exactMoney(r.opening) }];
  if (r.moneyIn > 0) rows.push({ label: `Coming in by ${by}`, amount: `+${exactMoney(r.moneyIn)}` });
  if (r.moneyOut > 0) {
    rows.push({ label: `Bills, saving and plans by ${by}${r.biggestBill ? ` (biggest: ${r.biggestBill})` : ""}`, amount: `−${exactMoney(r.moneyOut)}` });
  }
  if (r.cushion > 0) rows.push({ label: "Cushion you keep", amount: `−${exactMoney(r.cushion)}` });

  const left = add(r.opening, r.moneyIn, -r.moneyOut, -r.cushion);
  const total = { label: `Left for the ${r.days} ${r.days === 1 ? "day" : "days"} to ${by}`, amount: exactMoney(left) };
  if (left <= 0) return { rows, total, notes: ["There's nothing safe to spend until more money comes in."] };

  const days = daysBetween(week.start, earlier(sundayOf(week.start), end)) + 1;
  const pace = `That's about ${money(Math.floor(r.perWeek))} a week${days < 7 ? `, or ${money(week.planned)} for these ${days} ${days === 1 ? "day" : "days"}` : ""}.`;
  const notes = [pace, `${by} is your tightest day, so it sets the pace.`];
  if (week.spent > 0) {
    const rest = week.left < 0 ? `${money(Math.ceil(-week.left))} over` : `${money(Math.floor(week.left))} left`;
    notes.push(`You've spent ${exactMoney(week.spent)} this week, so that's ${rest}.`);
  }
  return { rows, total, notes };
}

export function matchText(unlogged: number): string {
  if (unlogged > 0.5) return `${exactMoney(unlogged)} wasn't logged. It's counted under Other.`;
  if (unlogged < -0.5) return `You have ${exactMoney(-unlogged)} more than Nudge thought. Balance updated.`;
  return "Spot on. Nothing missing.";
}

/** "$37 → Groceries", and what a misspelled name was taken for. */
export const readAs = (known: { name: string; typo: boolean } | null) => (known?.typo ? ` (read as ${known.name})` : "");

/** Newest first. Items from the same day go by when they were added. */
export function recentItems(state: NudgeState, count: number): LogItem[] {
  return state.log
    .map((item, i) => ({ item, i }))
    .sort((a, b) => b.item.date.localeCompare(a.item.date) || b.i - a.i)
    .slice(0, count)
    .map(({ item }) => item);
}

export function loggedText(item: { amount: number; date: string }, category: string, today: string): string {
  const day = item.date === today ? "" : ` on ${shortDay(item.date)}`;
  const lastWeek = item.date < mondayOf(today) ? ". Not counted in this week" : "";
  return `${item.amount < 0 ? "+" : ""}${exactMoney(Math.abs(item.amount))} → ${category}${day}${lastWeek}`;
}
