/** What the three screens say about a month. The totals come from history.ts. */
import { addDays } from "../runway";
import { dayName, monthEnd, monthStart, shortDay } from "./dates";
import { addMonths, monthName, monthOf, monthSpending, monthView, type MonthSpending } from "./history";
import { insights, type Insight } from "./insights";
import { investing } from "./invest";
import { add, exactMoney, money, roundUp } from "./money";
import { UNNAMED } from "./quick-add";
import { isEveryday, OTHER, type LogItem, type NudgeState } from "./state";

/** "March" */
export const shortMonth = (month: string) => monthName(month).split(" ")[0];
export const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Percent of income kept, or null without any. Rounded down, so it's never flattering. */
export function keptShare({ earned, saved }: Pick<MonthSpending, "earned" | "saved">): number | null {
  if (!earned || earned <= 0 || saved === null) return null;
  return Math.min(100, Math.floor((saved / earned) * 100 + 1e-9));
}

// --- Entries --------------------------------------------------------------------

/** Added by Nudge itself: a repeat, or the gap found by a bank match. */
export const addedItself = (item: LogItem) => !item.byHand && (item.kind === "bill" || item.kind === "match" || (item.kind === "income" && item.source !== undefined));

export interface EntryText {
  title: string;
  note: string;
}

export function entryText(state: NudgeState, item: LogItem): EntryText {
  const category = state.categories.find((c) => c.id === item.category)?.name ?? "Other";
  const income = state.incomes.find((i) => i.id === item.source)?.name;
  const under = item.unsorted ? "To sort" : item.kind === "planned" ? "Goal" : item.kind === "income" ? income ?? "Income" : category;
  const title = item.text === UNNAMED ? (item.unsorted ? "Purchase" : category) : capital(item.text);
  const parts = [under === title ? null : under, addedItself(item) && item.kind !== "match" ? "Added by itself" : null];
  return { title, note: parts.filter(Boolean).join(" · ") };
}

/** Newest day first, and within a day the last one added first. */
export function entriesByDay(state: NudgeState, month: string, today: string): { date: string; label: string; items: LogItem[] }[] {
  const days = new Map<string, LogItem[]>();
  for (const item of state.log) if (monthOf(item.date) === month) days.set(item.date, [item, ...(days.get(item.date) ?? [])]);
  const label = (date: string) => (date === today ? "Today" : date === addDays(today, -1) ? "Yesterday" : `${dayName(date)}, ${shortDay(date)}`);
  return Array.from(days.entries()).sort(([a], [b]) => b.localeCompare(a)).map(([date, items]) => ({ date, label: label(date), items }));
}

/** Days in a row with something added by hand. Today only counts once it has something, so the streak isn't lost before then. */
export function streak(state: NudgeState, today: string): number {
  const days = new Set(state.log.filter((l) => !addedItself(l)).map((l) => l.date));
  let day = days.has(today) ? today : addDays(today, -1);
  let count = 0;
  for (; days.has(day); day = addDays(day, -1)) count++;
  return count;
}

// --- Where it went ----------------------------------------------------------------

const NAMED = 4; // then everything else
export const GOALS = "goals";

export interface Part {
  id: string;
  name: string;
  amount: number;
  /** Percent of what was spent. */
  share: number;
  /** The categories in it. More than one for everything else. */
  ids: string[];
}

/** Spending by category, biggest first. The smallest are added together, and Other always comes last. */
export function partsOf(state: NudgeState, { byCategory, goals }: Pick<MonthSpending, "byCategory" | "goals">): Part[] {
  const spent = state.categories
    .filter((c) => c.type === "spending" && byCategory[c.id] > 0)
    .map(({ id, name }) => ({ id, name, amount: byCategory[id], ids: [id] }))
    .concat(goals > 0 ? [{ id: GOALS, name: "Goals", amount: goals, ids: [GOALS] }] : [])
    .sort((a, b) => b.amount - a.amount);
  const named = spent.filter((part) => part.id !== OTHER);
  const top = named.slice(0, NAMED);
  const rest = spent.filter((part) => !top.includes(part));
  if (rest.length > 0) top.push({ id: OTHER, name: rest.length === 1 ? rest[0].name : "Everything else", amount: add(...rest.map((p) => p.amount)), ids: rest.flatMap((p) => p.ids) });
  const total = add(...top.map((p) => p.amount));
  return top.map((part) => ({ ...part, share: Math.round((part.amount / total) * 100) }));
}

export const whereItWent = (state: NudgeState, month: string): Part[] => partsOf(state, monthSpending(state, month));

// --- Notes ------------------------------------------------------------------------

const NOTES = 3;
export type Note = Pick<Insight, "text" | "offer">;

/** This month is compared with the same days of the last one, so it's fair. */
function comparedWithLast(state: NudgeState, month: string, today: string): string | null {
  const last = addMonths(month, -1);
  const before = monthSpending(state, last);
  if (!before.source) return null;
  const now = monthOf(today) === month;
  if (now && before.source === "typed") return null; // only the whole month is known
  const paidBy = (from: string, to: string) => monthSpending({ ...state, log: state.log.filter((l) => l.date >= from && l.date <= to) }, monthOf(from)).spent;
  const lastDay = [`${last}-${today.slice(8)}`, monthEnd(`${last}-01`)].sort()[0];
  const spent = now ? paidBy(monthStart(today), today) : monthSpending(state, month).spent;
  const then = now ? paidBy(`${last}-01`, lastDay) : before.spent;
  const change = add(spent, -then);
  const when = now ? `by this day in ${shortMonth(last)}` : `in ${shortMonth(last)}`;
  const size = Math.abs(change) < 1 ? `about the same as ${when}` : `${money(Math.abs(change))} ${change < 0 ? "less" : "more"} than ${when}`;
  return `You${now ? "'ve" : ""} spent ${money(spent)}${now ? " so far" : ""}, ${size}.`;
}

/** `period` is a month or a year. */
function biggest(state: NudgeState, period: string): LogItem | null {
  const bought = state.log.filter((l) => l.date.startsWith(period) && isEveryday(l) && l.kind !== "match" && l.amount > 0 && l.text !== UNNAMED);
  return bought.reduce<LogItem | null>((top, l) => (top && top.amount >= l.amount ? top : l), null);
}

const biggestNote = (big: LogItem): Note => ({ text: `Your biggest single purchase was ${capital(big.text)}, ${exactMoney(big.amount)} on ${shortDay(big.date)}.` });

/** Up to three things worth knowing about a month. */
export function notes(state: NudgeState, month: string, today: string): Note[] {
  const found = month === monthOf(today) ? insights(state, today) : [];
  const pick = (...kinds: Insight["kind"][]): Note[] => found.filter((i) => kinds.includes(i.kind));
  const compared = comparedWithLast(state, month, today);
  const view = monthView(state, month);
  const [often] = view.repeats;
  const [top] = whereItWent(state, month).filter((part) => part.id !== OTHER);
  const big = biggest(state, month);
  const list: (Note | null)[] = [
    ...pick("monthly").slice(0, 1),
    compared ? { text: compared } : null,
    ...pick("weekend", "payday"),
    often ? { text: `${often.name}: ${often.times} times, ${money(often.total)} in total.` } : null,
    top ? { text: `${top.name} was the biggest part of it: ${money(top.amount)}, or ${top.share}% of spending.` } : null,
    big ? biggestNote(big) : null,
  ];
  return list.filter((note): note is Note => note !== null).slice(0, NOTES);
}

/** The same for a year. */
export function yearNotes(state: NudgeState, year: string, today: string): Note[] {
  const months = Array.from({ length: 12 }, (_, i) => addMonths(`${year}-01`, i)).filter((m) => m < monthOf(today));
  const done = months.map((month) => ({ month, view: monthSpending(state, month) })).filter(({ view }) => view.source);
  const most = done.reduce<(typeof done)[number] | null>((a, b) => (a && a.view.spent >= b.view.spent ? a : b), null);
  const least = done.reduce<(typeof done)[number] | null>((a, b) => (a && a.view.spent <= b.view.spent ? a : b), null);
  const counts = new Map<string, number>();
  for (const { month } of done) for (const { id, name } of whereItWent(state, month).slice(0, 1)) if (id !== OTHER) counts.set(name, (counts.get(name) ?? 0) + 1);
  const [first] = Array.from(counts).sort((a, b) => b[1] - a[1]);
  const big = biggest(state, year);
  const list: (Note | null)[] = [
    most && least && most.view.spent > least.view.spent ? { text: `You spent the most in ${shortMonth(most.month)}, ${money(most.view.spent)}, and the least in ${shortMonth(least.month)}, ${money(least.view.spent)}.` } : null,
    first && done.length > 1 && first[1] > 1 ? { text: `${first[0]} was your biggest cost in ${first[1]} of ${done.length} finished months.` } : null,
    big ? biggestNote(big) : null,
  ];
  return list.filter((note): note is Note => note !== null);
}

// --- Year ---------------------------------------------------------------------------

export interface YearBars {
  months: { month: string; earned: number | null; spent: number; empty: boolean; future: boolean }[];
  ticks: number[];
}

export function yearBars(state: NudgeState, year: string, today: string): YearBars {
  const months = Array.from({ length: 12 }, (_, i) => {
    const month = addMonths(`${year}-01`, i);
    const { source, earned, spent } = monthSpending(state, month);
    return { month, earned, spent, empty: source === null, future: month > monthOf(today) };
  });
  const highest = Math.max(1, ...months.map((m) => Math.max(m.earned ?? 0, m.spent)));
  const step = roundUp(highest / 3);
  return { months, ticks: Array.from({ length: Math.ceil(highest / step) + 1 }, (_, i) => i * step) };
}

// --- Recap ----------------------------------------------------------------------------

const RECAP_DAYS = 7;

/** Last month, from the 1st until it's closed, for a week at most. Null if there's nothing to say. */
export function recapDue(state: NudgeState, today: string): string | null {
  const last = addMonths(monthOf(today), -1);
  const seen = state.recapSeen !== undefined && state.recapSeen >= last;
  return !seen && Number(today.slice(8)) <= RECAP_DAYS && monthSpending(state, last).source ? last : null;
}

export interface RecapCard {
  title: string;
  amount: number;
  note: string;
}

export function recap(state: NudgeState, month: string): RecapCard[] {
  const view = monthSpending(state, month);
  const name = shortMonth(month);
  const share = keptShare(view);
  const kept: RecapCard =
    view.saved === null || view.earned === null || view.earned <= 0
      ? { title: `In ${name} you spent`, amount: view.spent, note: "Add what came in to see how much you kept." }
      : view.saved < 0
        ? { title: `In ${name} you went over by`, amount: -view.saved, note: `${exactMoney(view.earned)} came in, and more than that went out.` }
        : { title: `In ${name} you kept`, amount: view.saved, note: `${share}% of the ${exactMoney(view.earned)} that came in.` };

  const parts = whereItWent(state, month);
  const before = monthSpending(state, addMonths(month, -1));
  const change = add(view.spent, -before.spent);
  const compared = !before.source ? "" : Math.abs(change) < 1 ? ` You spent about the same as the month before.` : ` In all, you spent ${money(Math.abs(change))} ${change < 0 ? "less" : "more"} than the month before.`;
  const went: RecapCard = parts[0]
    ? { title: `Most went to ${parts[0].name}`, amount: parts[0].amount, note: `${parts[0].share}% of what you spent.${compared}` }
    : { title: "You spent", amount: 0, note: `Nothing logged as spent.${compared}` };

  const { goal, waiting, left } = investing(state, month);
  const skipped = add(waiting, left);
  const invested: RecapCard = {
    title: "You invested",
    amount: view.invested,
    note: skipped > 0 ? `${exactMoney(skipped)} of your goal is waiting to invest.` : goal > 0 ? "You reached your goal." : state.investGoals?.some((g) => g.amount > 0) ? "Your invest goal started after this month." : "Set a monthly invest goal in Settings to build on it.",
  };
  return [kept, went, invested];
}
