/** The Add screen: one entry, for any date, that can repeat. */
import { addDays } from "../runway";
import { logIncome, logPurchase, logUnsorted, marked, saveCategory, saveIncome } from "./actions";
import { categoryFor, nameToLearn, UNNAMED, usedBefore } from "./quick-add";
import { makeBill, makeRepeating } from "./schedule";
import { newId, OTHER, type Category, type Frequency, type LogItem, type NudgeState, type Per } from "./state";

export type Segment = "spent" | "in" | "invest";
export type Repeat = "never" | Exclude<Frequency, "once">;

export interface Entry {
  segment: Segment;
  amount: number;
  /** The store, or where money came from. Can be blank. */
  name: string;
  /**
   * A category, or for money in, which income. Null if it wasn't picked: a
   * purchase then waits to be sorted.
   */
  category: string | null;
  /** Money in that goes back into a spending category. */
  refund?: boolean;
  date: string;
  repeat: Repeat;
  /** The category was tapped, so it's remembered for this store. */
  picked?: boolean;
}

export const FIRST_DAY = "2000-01-01";
const MAX_DAYS = 731;
const PER: Record<Repeat, Per> = { never: "once", weekly: "week", biweekly: "biweekly", monthly: "month" };

/** What's wrong with a date, or null. Anything in the past is fine, but a repeat fills in every one since. */
export function dateProblem(date: string, repeat: Repeat, today: string): string | null {
  if (!date) return "Pick a date.";
  if (date < FIRST_DAY) return "Pick a date from 2000 on.";
  if (date > addDays(today, MAX_DAYS)) return "Pick a date within two years.";
  return repeat !== "never" && date < addDays(today, -MAX_DAYS) ? "A repeat can start up to two years ago." : null;
}

/** Categories an entry can go in: names only, not the payments that repeat in them. */
export const choices = (state: NudgeState, segment: Segment): Category[] =>
  state.categories.filter((c) => !c.removed && !c.next && (segment === "invest" ? c.type !== "spending" : c.type === "spending"));

/** The category this store went to before, or usually goes to. Null if it isn't known. */
export function suggest(state: NudgeState, segment: Segment, name: string): string | null {
  const text = name.trim();
  if (!text || segment === "in") return null;
  const allowed = choices(state, segment).map((c) => c.id);
  return [...usedBefore(state, text), categoryFor(state, text)].find((id): id is string => id !== null && allowed.includes(id)) ?? null;
}

/** For someone who invests before they have a category for it. */
export const newInvestments = (): Category => ({ id: newId(), name: "Investments", amount: 0, per: "month", type: "investing" });

export function addEntry(state: NudgeState, entry: Entry, today: string): NudgeState {
  if (entry.segment === "invest" && !entry.category) {
    const investments = newInvestments();
    return addEntry(saveCategory(state, investments, today), { ...entry, category: investments.id }, today);
  }
  const next = entry.repeat === "never" && entry.date <= today ? addNow(state, entry, today) : addToCome(state, entry, today);
  const old = new Set(state.log);
  const own = (l: LogItem) => l.date === entry.date && (l.kind === "bill" || (l.kind === "income" && l.source));
  return { ...next, log: next.log.map((l) => (old.has(l) ? l : { ...marked(state, l), ...(own(l) ? { byHand: true as const } : {}) })) };
}

function addNow(state: NudgeState, { segment, amount, name, category, refund, date, picked }: Entry, today: string): NudgeState {
  const text = name.trim();
  if (segment === "in" && !refund) {
    const source = state.incomes.find((i) => i.id === category);
    const next = logIncome(state, { text: text || source?.name || "Money in", amount: -amount, date }, today);
    return source ? { ...next, log: next.log.map((l, i) => (i === next.log.length - 1 ? { ...l, source: source.id } : l)) } : next;
  }
  const purchase = { text: text || (refund ? "money back" : UNNAMED), amount: refund ? -amount : amount, date };
  if (!category) return logUnsorted(state, purchase, today);
  // A store that goes to several categories is chosen each time, so there's nothing to remember.
  const learned = picked && !refund && usedBefore(state, text).length < 2 ? nameToLearn(state, purchase.text) : null;
  return logPurchase(state, purchase, category, today, learned);
}

/** Something that repeats, or is still to come. Any dates up to today are filled in. */
function addToCome(state: NudgeState, { segment, amount, name, category, date, repeat }: Entry, today: string): NudgeState {
  const found = state.categories.find((c) => c.id === (category ?? OTHER));
  if (segment === "in") {
    const income = state.incomes.find((i) => i.id === category)?.name;
    return saveIncome(state, makeRepeating(newId(), name.trim() || income || "Money in", amount, repeat === "never" ? "once" : repeat, date), today);
  }
  const into = found ?? state.categories.find((c) => c.id === OTHER)!;
  return saveCategory(state, { ...makeBill(newId(), name.trim() || into.name, amount, PER[repeat], date, into.type), into: into.id }, today);
}

