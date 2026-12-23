/** Looking back at past months. Nothing here changes the balance or this week. Months are "YYYY-MM". */
import { add } from "./money";
import { roundUp } from "./plan-view";
import { isEveryday, OTHER, type Envelope, type LogItem, type NudgeState, type PastMonth } from "./state";

const REPEATS = 3;
const MONTHS_TO_PICK = 24;

export const monthOf = (date: string) => date.slice(0, 7);

export function addMonths(month: string, count: number): string {
  const index = Number(month.slice(0, 4)) * 12 + Number(month.slice(5)) - 1 + count;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
}

/** "March 2026" */
export function monthName(month: string): string {
  return new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", month: "long", year: "numeric" });
}

// --- Typed months ---------------------------------------------------------------

const typedMonth = (state: NudgeState, month: string) => state.history.find((past) => past.month === month);

/** Adds a month, or replaces it if it's already there. */
export function savePastMonth(state: NudgeState, month: string, totals: Record<string, number>): NudgeState {
  const past: PastMonth = { month, totals };
  return { ...state, history: [...state.history.filter((p) => p.month !== month), past].sort((a, b) => a.month.localeCompare(b.month)) };
}

export const deletePastMonth = (state: NudgeState, month: string): NudgeState => ({
  ...state,
  history: state.history.filter((past) => past.month !== month),
});

/** Finished months from the last two years that haven't been typed in, newest first. */
export function monthsToAdd(state: NudgeState, today: string): string[] {
  return Array.from({ length: MONTHS_TO_PICK }, (_, i) => addMonths(monthOf(today), -1 - i)).filter((month) => !typedMonth(state, month));
}

// --- One month --------------------------------------------------------------------

/** Everyday spending only: no bills, goals or Coming up items. */
const loggedIn = (state: NudgeState, month: string): LogItem[] => state.log.filter((l) => isEveryday(l) && monthOf(l.date) === month);

export interface MonthSpending {
  /** Typed totals stand for the whole month, so they replace anything logged in it. */
  source: "typed" | "logged" | null;
  total: number;
  byEnvelope: Record<string, number>;
}

export function monthSpending(state: NudgeState, month: string): MonthSpending {
  const typed = typedMonth(state, month);
  const items = loggedIn(state, month);
  const byEnvelope = Object.fromEntries(
    state.envelopes.map((e) => [e.id, typed ? typed.totals[e.id] ?? 0 : add(...items.filter((l) => l.envelope === e.id).map((l) => l.amount))])
  );
  return { source: typed ? "typed" : items.length > 0 ? "logged" : null, total: add(...Object.values(byEnvelope)), byEnvelope };
}

/** Weekly limits count for the average number of weeks in a month. */
export const monthlyLimit = (envelope: Envelope) => (envelope.per === "month" ? envelope.limit : add((envelope.limit * 52) / 12));

export interface MonthView extends MonthSpending {
  envelopes: { envelope: Envelope; used: number; limit: number; over: number }[];
  repeats: { name: string; times: number; total: number }[];
}

export function monthView(state: NudgeState, month: string): MonthView {
  const spending = monthSpending(state, month);
  const groups = new Map<string, LogItem[]>();
  for (const item of loggedIn(state, month)) {
    const word = item.text.split(" ")[0];
    if (item.amount > 0 && item.kind !== "match" && word !== "purchase") groups.set(word, [...(groups.get(word) ?? []), item]);
  }
  return {
    ...spending,
    envelopes: state.envelopes.map((envelope) => {
      const used = spending.byEnvelope[envelope.id];
      const limit = monthlyLimit(envelope);
      return { envelope, used, limit, over: Math.max(0, add(used, -limit)) };
    }),
    repeats: Array.from(groups)
      .filter(([, items]) => items.length >= 2)
      .map(([word, items]) => ({ name: word.charAt(0).toUpperCase() + word.slice(1), times: items.length, total: add(...items.map((l) => l.amount)) }))
      .sort((a, b) => b.total - a.total)
      .slice(0, REPEATS),
  };
}

/** The first month with anything in it, or this one. */
export function firstMonth(state: NudgeState, today: string): string {
  const months = [...state.history.map((past) => past.month), ...state.log.filter(isEveryday).map((l) => monthOf(l.date))];
  return months.reduce((first, month) => (month < first ? month : first), monthOf(today));
}

// --- One year -----------------------------------------------------------------------

/** Colors run out after this many envelopes, so any more are drawn as part of Other. */
const GROUPS = 6;

export interface YearMonth {
  month: string;
  source: MonthSpending["source"];
  total: number;
  /** Dollars for each of the view's groups. Never negative, so they can be drawn. */
  parts: number[];
  future: boolean;
}

export interface YearView {
  /** Envelopes in their usual order, with Other last. */
  groups: { id: string; name: string }[];
  months: YearMonth[];
  /** Amounts with a gridline, from $0 up. */
  ticks: number[];
  /** Finished months only, since this one is still going. Null if there are none. */
  stats: { average: number; count: number; biggest: YearMonth; smallest: YearMonth } | null;
}

export function yearView(state: NudgeState, year: string, today: string): YearView {
  const named = state.envelopes.filter((e) => e.id !== OTHER).slice(0, GROUPS);
  const rest = state.envelopes.filter((e) => !named.includes(e));
  const now = monthOf(today);
  const months = Array.from({ length: 12 }, (_, i): YearMonth => {
    const month = addMonths(`${year}-01`, i);
    const { source, total, byEnvelope } = monthSpending(state, month);
    const parts = [...named.map((e) => byEnvelope[e.id]), add(...rest.map((e) => byEnvelope[e.id]))].map((amount) => Math.max(0, amount));
    return { month, source, total, parts, future: month > now };
  });
  const highest = Math.max(1, ...months.map((m) => add(...m.parts)));
  const step = roundUp(highest / 4);
  const done = months.filter((m) => m.source && m.month < now);
  return {
    groups: [...named.map(({ id, name }) => ({ id, name })), { id: OTHER, name: state.envelopes.find((e) => e.id === OTHER)?.name ?? "Other" }],
    months,
    ticks: Array.from({ length: Math.ceil(highest / step) + 1 }, (_, i) => i * step),
    stats:
      done.length === 0
        ? null
        : {
            average: add(...done.map((m) => m.total)) / done.length,
            count: done.length,
            biggest: done.reduce((a, b) => (b.total > a.total ? b : a)),
            smallest: done.reduce((a, b) => (b.total < a.total ? b : a)),
          },
  };
}
