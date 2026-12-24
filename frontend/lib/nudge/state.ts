/** What Nudge remembers. It is kept only in this browser. */
import { defaultEndDate } from "../student-plan";
import { daysBetween, isDate } from "./dates";
import { add } from "./money";

export type Frequency = "once" | "weekly" | "biweekly" | "monthly";

export interface RepeatingItem {
  id: string;
  name: string;
  amount: number;
  frequency: Frequency;
  /** The next date it happens. Everything before this is already in the balance. */
  next: string;
  /** Monthly only: the intended day, so the 31st returns to the 31st after February. */
  dayOfMonth?: number;
  /** Off the list, but still needed to show past months. */
  removed?: true;
}

export interface Goal {
  id: string;
  name: string;
  amount: number;
  date: string;
}

export interface LogItem {
  id: string;
  date: string;
  text: string;
  /** Money spent. Negative for money that came in. */
  amount: number;
  category: string;
  /**
   * "match": found by a bank match. "bill": paid itself on its due date.
   * "saving": put into savings or investments, not spent. "planned": a goal.
   * "income": money in that isn't for a category.
   */
  kind?: "match" | "bill" | "saving" | "planned" | "income";
  /** Only an amount was typed. It counts under Other until it's sorted. */
  unsorted?: true;
  /** Income that arrived by itself: which one. */
  source?: string;
  /** Added with a date in the past, so the balance already includes it. */
  historyOnly?: true;
  /** Already part of the totals typed for its month. Only in older data, where totals replaced the entries. */
  inTotal?: true;
  /** Added by the user, though its kind usually adds itself. */
  byHand?: true;
}

/** Everyday spending, including money put back in a category. */
export const isEveryday = (item: LogItem) => item.kind === undefined || item.kind === "match";

/** A whole month typed in as totals. They add to any entries in it. */
export interface PastMonth {
  /** "YYYY-MM" */
  month: string;
  /** Dollars by category id. */
  totals: Record<string, number>;
  /** The same for each income, if any was typed. */
  income?: Record<string, number>;
  /** The bank balance was changed by these totals. Not set if it already included them. */
  inBank?: true;
}

/** "once" always has a date. */
export type Per = "week" | "biweekly" | "month" | "once";

/** Something money goes to: rent, groceries, investments. */
export interface Category {
  id: string;
  name: string;
  /** For a payment, what to expect. For everyday spending, the limit, or 0 for none. For saving, what to set aside. */
  amount: number;
  per: Per;
  /** Saving and investing are put aside, so they never count as spent. */
  type: "spending" | "saving" | "investing";
  /** The next due date. With one, it pays itself. Without one, purchases are logged by hand. */
  next?: string;
  /** Monthly with a due date only: the intended day, as for income. */
  dayOfMonth?: number;
  /** A payment that repeats, or is still to come: the category it counts under. */
  into?: string;
  /** Fixed or flexible, as chosen by the user. Not set while Nudge works it out. */
  fixed?: boolean;
  /** Taken off the list, but still needed to show past months. */
  removed?: true;
}

/** What to invest each month, from a month on. */
export interface InvestGoal {
  /** "YYYY-MM" */
  from: string;
  /** 0 for no goal. */
  amount: number;
  /** Anything still waiting from before was let go. */
  fresh?: true;
  /** What was typed, if it isn't a monthly amount. `amount` is what that comes to in a month. */
  typed?: { amount: number; per: "week" | "biweekly" };
}

/** The numbers behind this week's amount, saved with it so the explanation always matches. */
export interface WeekReason {
  opening: number;
  moneyIn: number;
  moneyOut: number;
  biggestBill: string | null;
  cushion: number;
  /** The tightest day, which sets the pace. */
  until: string;
  days: number;
  perWeek: number;
}

export interface WeekRecord {
  monday: string;
  /** Monday, or the setup day in the first week. */
  start: string;
  amount: number;
  reason: WeekReason | null;
}

export interface NudgeState {
  setupDone: boolean;
  /** The day setup finished. The starting balance already includes anything bought before it. */
  startedOn: string | null;
  /** What's yours to spend: money in the bank, minus the credit card balance owed. */
  balance: number;
  /** Null when no card is tracked. */
  cardOwed: number | null;
  end: string;
  cushion: number;
  incomes: RepeatingItem[];
  goals: Goal[];
  categories: Category[];
  log: LogItem[];
  /** Which category the user picked for each store or word. These win over the built-in list. */
  learned: Record<string, string>;
  /** Dates income arrived. */
  paydays: string[];
  /** Purchases the user said aren't monthly. */
  dismissed: string[];
  week: WeekRecord | null;
  lastMatch: string | null;
  lastBackup: string | null;
  history: PastMonth[];
  /** One total to spend in a month, or null for none. Only used while no category has a limit. Missing until older data is upgraded. */
  budget?: number | null;
  /** Oldest first. Missing until older data is upgraded, when each category has its own. */
  investGoals?: InvestGoal[];
  /** The last month whose recap was closed, "YYYY-MM". */
  recapSeen?: string;
}

/** Catches purchases without a better home, so it can't be removed. */
export const OTHER = "other";

export function blankState(today: string): NudgeState {
  return {
    setupDone: false,
    startedOn: null,
    balance: 0,
    cardOwed: null,
    end: defaultEndDate(today),
    cushion: 100,
    incomes: [],
    goals: [],
    categories: [
      { id: "home", name: "Rent", amount: 0, per: "month", type: "spending" },
      { id: "groc", name: "Groceries", amount: 0, per: "month", type: "spending" },
      { id: "eat", name: "Eating out", amount: 0, per: "month", type: "spending" },
      { id: "ride", name: "Transport", amount: 0, per: "month", type: "spending" },
      { id: "shop", name: "Shopping", amount: 0, per: "month", type: "spending" },
      { id: "fun", name: "Fun", amount: 0, per: "month", type: "spending" },
      { id: OTHER, name: "Other", amount: 0, per: "month", type: "spending" },
    ],
    log: [],
    learned: {},
    paydays: [],
    dismissed: [],
    week: null,
    lastMatch: null,
    lastBackup: null,
    history: [],
    budget: null,
    investGoals: [],
  };
}

export const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

// --- Checking saved or imported data --------------------------------------

type Fields = Record<string, unknown>;
class BadData extends Error {}

function check<T>(ok: boolean, value: T): T {
  if (!ok) throw new BadData();
  return value;
}
const fields = (value: unknown) =>
  check(typeof value === "object" && value !== null && !Array.isArray(value), value as Fields);
const list = <T>(value: unknown, read: (item: Fields) => T): T[] =>
  check(Array.isArray(value), value as unknown[]).map((item) => read(fields(item)));
const text = (value: unknown) => check(typeof value === "string", value as string);
const texts = (value: unknown) => check(Array.isArray(value), value as unknown[]).map(text);
const signed = (value: unknown) =>
  check(typeof value === "number" && Number.isFinite(value) && Math.abs(value) < 1e9, value as number);
const amount = (value: unknown) => check(signed(value) >= 0, value as number);
const optional = <T>(value: unknown, read: (value: unknown) => T): T | null => (value === undefined || value === null ? null : read(value));
// The year limits stop a damaged file from asking for thousands of years of forecast.
const date = (value: unknown) => check(isDate(value) && value >= "2000-01-01" && value < "2100-01-01", value as string);
const month = (value: unknown) => date(`${text(value)}-01`).slice(0, 7);
const oneOf = <T extends string>(value: unknown, options: readonly T[]) => check(options.includes(value as T), value as T);

function repeating(item: Fields): RepeatingItem {
  const frequency = oneOf(item.frequency, ["once", "weekly", "biweekly", "monthly"] as const);
  const base = {
    id: text(item.id), name: text(item.name), amount: amount(item.amount), frequency, next: date(item.next),
    ...(item.removed === true ? { removed: true as const } : {}),
  };
  if (frequency !== "monthly") return base;
  const day = signed(item.dayOfMonth);
  return { ...base, dayOfMonth: check(Number.isInteger(day) && day >= 1 && day <= 31, day) };
}

function week(value: unknown): WeekRecord | null {
  if (value === null) return null;
  const saved = fields(value);
  const reason = saved.reason === null ? null : fields(saved.reason);
  return {
    monday: date(saved.monday),
    start: date(saved.start),
    amount: amount(saved.amount),
    reason: reason && {
      opening: signed(reason.opening),
      moneyIn: amount(reason.moneyIn),
      moneyOut: amount(reason.moneyOut),
      biggestBill: reason.biggestBill === null ? null : text(reason.biggestBill),
      cushion: amount(reason.cushion),
      until: date(reason.until),
      days: amount(reason.days),
      perWeek: amount(reason.perWeek),
    },
  };
}

function pastMonth(past: Fields, category: (id: string) => string, source: (id: string) => string): PastMonth {
  const read = (value: unknown, known: (id: string) => string) => {
    const totals: Record<string, number> = {};
    for (const [id, total] of Object.entries(fields(value))) totals[known(id)] = add(totals[known(id)] ?? 0, amount(total));
    return totals;
  };
  const income = optional(past.income, (value) => read(value, source)); // not in months typed before income was asked for
  return { month: month(past.month), totals: read(past.totals, category), ...(income ? { income } : {}), ...(past.inBank === true ? { inBank: true as const } : {}) };
}

/**
 * Before format 6, a month's totals replaced its entries, apart from those added
 * later ("onTop"). Marking the replaced ones keeps every old month as it was.
 */
function wasReplaced(item: LogItem, onTop: boolean, history: PastMonth[]): boolean {
  const past = history.find((p) => p.month === item.date.slice(0, 7));
  if (!past || onTop || (item.kind === "planned" && item.amount >= 0)) return false;
  const moneyIn = item.kind === "income" || item.kind === "planned";
  const typed = moneyIn ? past.income : past.totals;
  return !!typed && !(item.historyOnly && typed[moneyIn ? item.source ?? OTHER : item.category] === undefined);
}

/** Coming up items, from before they became one-time income and categories. */
function readPlans(saved: Fields): { incomes: RepeatingItem[]; categories: Category[] } {
  const plans = (optional(saved.plans, (value) => list(value, (p) => p)) ?? []).map((p) => ({
    item: { id: text(p.id), name: text(p.name), amount: amount(p.amount) }, moneyIn: oneOf(p.direction, ["in", "out"] as const) === "in", next: date(p.date),
  }));
  return {
    incomes: plans.filter((p) => p.moneyIn).map(({ item, next }) => ({ ...item, frequency: "once", next })),
    categories: plans.filter((p) => !p.moneyIn).map(({ item, next }) => ({ ...item, per: "once", type: "spending", next })),
  };
}

const typedGoal = (typed: Fields) => ({ amount: amount(typed.amount), per: oneOf(typed.per, ["week", "biweekly"] as const) });

function category(item: Fields): Category {
  const id = text(item.id);
  const base = { id, name: text(item.name), amount: amount(item.amount), per: oneOf(item.per, ["week", "biweekly", "month", "once"] as const) };
  if (id === OTHER) return { ...base, type: "spending" }; // always there for purchases without a better home
  const next = optional(item.next, date);
  const day = next && base.per === "month" ? check(Number.isInteger(item.dayOfMonth) && signed(item.dayOfMonth) >= 1 && signed(item.dayOfMonth) <= 31, item.dayOfMonth as number) : null;
  return {
    ...base,
    type: oneOf(item.type, ["spending", "saving", "investing"] as const),
    ...(next ? { next } : {}),
    ...(day ? { dayOfMonth: day } : {}),
    ...(typeof item.into === "string" ? { into: item.into } : {}),
    ...(typeof item.fixed === "boolean" ? { fixed: item.fixed } : {}),
    ...(item.removed === true ? { removed: true as const } : {}),
  };
}

const PER = { once: "once", weekly: "week", biweekly: "biweekly", monthly: "month" } as const;

/** The categories, made from bills and envelopes if the data is from before there were any. */
function readCategories(saved: Fields): Category[] {
  let categories: Category[];
  if (saved.categories !== undefined) {
    categories = list(saved.categories, category);
  } else {
    const envelopes = list(saved.envelopes, (e) => category({ ...e, amount: e.limit, type: "spending" }));
    const bills = list(saved.bills, repeating).map(({ id, name, amount, frequency, next, dayOfMonth }) => {
      const clash = envelopes.some((e) => e.id === id);
      return category({ id: clash ? `bill-${id}` : id, name, amount, per: PER[frequency], type: "spending", next, dayOfMonth });
    });
    categories = [...bills, ...envelopes];
  }
  if (!categories.some((c) => c.id === OTHER)) categories.push({ id: OTHER, name: "Other", amount: 0, per: "week", type: "spending" });
  return categories;
}

const INVESTMENTS = /\b(invest\w*|stocks?|etfs?|index funds?|401k|roth|ira|brokerage|crypto|bitcoin|robinhood|fidelity|vanguard|schwab)\b/i;

/** Before format 4, investments were kept as saving. The name is the only way to tell. */
const splitInvesting = (item: Category): Category => (item.type === "saving" && INVESTMENTS.test(item.name) ? { ...item, type: "investing" } : item);

/**
 * A complete state, or null if anything in it is missing or unreadable. The
 * format is in the data itself, except in a backup, which has it outside.
 */
export function readState(value: unknown, backupFormat?: number): NudgeState | null {
  try {
    const saved = fields(value);
    const format = backupFormat ?? (typeof saved.format === "number" ? saved.format : 3); // 3 and earlier didn't always say
    const plans = readPlans(saved);
    const current = format < 4 ? readCategories(saved).map(splitInvesting) : readCategories(saved);
    const ordered = [...current.filter((c) => c.id !== OTHER), ...plans.categories, ...current.filter((c) => c.id === OTHER)];
    const categories = ordered.map((c) => (c.into === undefined || ordered.some((other) => other.id === c.into) ? c : { ...c, into: OTHER }));
    const incomes = [...list(saved.incomes, repeating), ...plans.incomes];
    const knownIncome = (id: string) => (incomes.some((i) => i.id === id) ? id : OTHER);
    const known = (id: string) => (categories.some((e) => e.id === id) ? id : OTHER);
    const history = optional(saved.history, (value) => list(value, (past) => pastMonth(past, known, knownIncome))) ?? [];
    const inTotal = (item: LogItem, from: Fields) => (format < 6 ? wasReplaced(item, from.onTop === true, history) : from.inTotal === true);
    return {
      setupDone: check(typeof saved.setupDone === "boolean", saved.setupDone as boolean),
      startedOn: saved.startedOn === null ? null : date(saved.startedOn),
      balance: signed(saved.balance),
      cardOwed: optional(saved.cardOwed, amount), // not in data saved before cards were added
      end: date(saved.end),
      cushion: amount(saved.cushion),
      incomes,
      goals: list(saved.goals, (g) => ({ id: text(g.id), name: text(g.name), amount: amount(g.amount), date: date(g.date) })),
      categories,
      log: list(saved.log, (l) => {
        const item: LogItem = {
          id: text(l.id), date: date(l.date), text: text(l.text), amount: signed(l.amount), category: known(text(l.category ?? l.envelope)), // "envelope" before categories
          ...(l.kind === undefined ? {} : { kind: oneOf(l.kind, ["match", "bill", "saving", "planned", "income"] as const) }),
          ...(l.unsorted === true ? { unsorted: true as const } : {}),
          ...(typeof l.source === "string" ? { source: knownIncome(l.source) } : {}),
          ...(l.historyOnly === true ? { historyOnly: true as const } : {}),
          ...(l.byHand === true ? { byHand: true as const } : {}),
        };
        return inTotal(item, l) ? { ...item, inTotal: true as const } : item;
      }),
      learned: Object.fromEntries(Object.entries(fields(saved.learned)).map(([word, id]) => [word, known(text(id))])),
      paydays: texts(saved.paydays).map(date),
      dismissed: texts(saved.dismissed),
      week: week(saved.week),
      lastMatch: saved.lastMatch === null ? null : date(saved.lastMatch),
      lastBackup: optional(saved.lastBackup, date),
      history,
      ...(saved.budget === undefined ? {} : { budget: optional(saved.budget, amount) }),
      ...(saved.investGoals === undefined
        ? {}
        : { investGoals: list(saved.investGoals, (g) => ({ from: month(g.from), amount: amount(g.amount), ...(g.fresh === true ? { fresh: true as const } : {}), ...(g.typed === undefined ? {} : { typed: typedGoal(fields(g.typed)) }) })) }),
      ...(saved.recapSeen === undefined ? {} : { recapSeen: month(saved.recapSeen) }),
    };
  } catch (error) {
    if (error instanceof BadData) return null;
    throw error;
  }
}

// --- Saving in this browser -----------------------------------------------

/**
 * Never change this key. A new one would hide anything saved by an older page
 * that's still open or stored for offline use. When the format changes, raise
 * FORMAT, teach readState the old one, and add a sample to saved-formats.test.ts.
 */
export const STORAGE_KEY = "nudge.app.v3";
const FORMAT = 6;
/** Earlier formats, newest first: with Coming up items, and with bills and envelopes. Read once and never written, so they're still there if anything goes wrong. */
export const OLD_KEYS = ["nudge.app.v2", "nudge.app.v1"];
/** What was saved just before the move to one monthly budget. Written once, in case it's ever needed. */
export const SAFE_COPY = "nudge.app.before-5";
type Store = Pick<Storage, "getItem" | "setItem">;

/** For "Start over", which promises to delete everything. */
export function deleteOldCopy(): void {
  try {
    [...OLD_KEYS, SAFE_COPY].forEach((key) => window.localStorage.removeItem(key));
  } catch {
    // Storage is blocked, so there's nothing saved.
  }
}

/** False if the browser won't let us save (storage blocked or full). */
export function saveState(store: Store, state: NudgeState): boolean {
  try {
    store.setItem(STORAGE_KEY, JSON.stringify({ format: FORMAT, ...state }));
    return true;
  } catch {
    return false;
  }
}

function keepCopy(store: Store, saved: string): void {
  try {
    store.setItem(SAFE_COPY, saved);
  } catch {
    // No room for a second copy. The first is untouched.
  }
}

/**
 * "unreadable" is separate from "empty" so the page can warn before saving over
 * damaged data. "newer" was saved by a later version than this page, which would
 * lose whatever it doesn't know about.
 */
export type Loaded = { status: "ok"; state: NudgeState } | { status: "empty" | "unreadable" | "newer" };

export function loadState(store: Store): Loaded {
  try {
    const saved = [STORAGE_KEY, ...OLD_KEYS].map((key) => store.getItem(key)).find((text) => text !== null) ?? null;
    if (saved === null) return { status: "empty" };
    const value: unknown = JSON.parse(saved);
    const format = (value as Fields | null)?.format;
    if (typeof format === "number" && format > FORMAT) return { status: "newer" };
    const state = readState(value);
    if (state && !(typeof format === "number" && format >= 5) && store.getItem(SAFE_COPY) === null) keepCopy(store, saved);
    return state ? { status: "ok", state } : { status: "unreadable" };
  } catch {
    return { status: "unreadable" };
  }
}

// --- Backup file ------------------------------------------------------------

const BACKUP_VERSION = FORMAT;
const OLD_VERSIONS: unknown[] = [1, 2, 3, 4, 5]; // readState turns what they hold into what it is now
const BACKUP_DAYS = 7;

/** True when the last backup, or setup if there isn't one, was more than a week ago. */
export function backupDue(state: NudgeState, today: string): boolean {
  const since = state.lastBackup ?? state.startedOn;
  return since !== null && daysBetween(since, today) > BACKUP_DAYS;
}

export function exportBackup(state: NudgeState, today: string): { fileName: string; text: string } {
  return {
    fileName: `nudge-backup-${today}.json`,
    text: JSON.stringify({ app: "nudge", version: BACKUP_VERSION, exportedOn: today, state: { ...state, lastBackup: today } }, null, 2),
  };
}

/** For handing everything to another address. Not a backup, so it doesn't count as one. */
export const handOver = (state: NudgeState) => JSON.stringify({ app: "nudge", version: BACKUP_VERSION, state });

export function importBackup(fileText: string): { state: NudgeState } | { error: string } {
  const notBackup = { error: "That isn't a Nudge backup file." };
  let file: Fields;
  try {
    file = fields(JSON.parse(fileText));
  } catch {
    return notBackup;
  }
  if (file.app !== "nudge") return notBackup;
  if (file.version !== BACKUP_VERSION && !OLD_VERSIONS.includes(file.version)) return { error: "That backup was made by a different version of Nudge." };
  const state = readState(file.state, file.version as number);
  return state ? { state } : { error: "That backup is damaged, so nothing was changed." };
}
