/** What Nudge remembers. It is kept only in this browser. */
import { defaultEndDate } from "../student-plan";
import { daysBetween, isDate } from "./dates";
import { add } from "./money";

export type Frequency = "weekly" | "biweekly" | "monthly";

export interface RepeatingItem {
  id: string;
  name: string;
  amount: number;
  frequency: Frequency;
  /** The next date it happens. Everything before this is already in the balance. */
  next: string;
  /** Monthly only: the intended day, so the 31st returns to the 31st after February. */
  dayOfMonth?: number;
}

export interface Goal {
  id: string;
  name: string;
  amount: number;
  date: string;
}

export interface PlannedItem {
  id: string;
  name: string;
  amount: number;
  direction: "in" | "out";
  date: string;
}

export interface LogItem {
  id: string;
  date: string;
  text: string;
  /** Money spent. Negative for money that came in. */
  amount: number;
  envelope: string;
  /** "match": found by a bank match. "planned": a goal or Coming up item. "income": extra money that isn't for an envelope. */
  kind?: "match" | "planned" | "income";
}

/** Everyday spending, including money put back in an envelope. */
export const isEveryday = (item: LogItem) => item.kind !== "planned" && item.kind !== "income";

/** A month from before Nudge, typed in as totals. Only for looking back. */
export interface PastMonth {
  /** "YYYY-MM" */
  month: string;
  /** Dollars by envelope id. */
  totals: Record<string, number>;
}

export interface Envelope {
  id: string;
  name: string;
  limit: number;
  per: "week" | "month";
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
  bills: RepeatingItem[];
  goals: Goal[];
  plans: PlannedItem[];
  envelopes: Envelope[];
  log: LogItem[];
  /** Which envelope each word belongs to. */
  learned: Record<string, string>;
  /** Dates income arrived. */
  paydays: string[];
  /** Purchases the user said aren't monthly bills. */
  dismissed: string[];
  week: WeekRecord | null;
  lastMatch: string | null;
  lastBackup: string | null;
  history: PastMonth[];
}

/** Catches purchases without a better home, so it can't be removed. */
export const OTHER = "other";

const STARTER_WORDS: Record<string, string> = {
  walmart: "groc", hyvee: "groc", "hy-vee": "groc", aldi: "groc", costco: "groc", grocery: "groc", groceries: "groc", trader: "groc",
  coffee: "eat", starbucks: "eat", chipotle: "eat", pizza: "eat", lunch: "eat", dinner: "eat", boba: "eat", mcdonalds: "eat", doordash: "eat",
  movie: "fun", concert: "fun", amazon: "shop", target: "shop",
};

export function blankState(today: string): NudgeState {
  return {
    setupDone: false,
    startedOn: null,
    balance: 0,
    cardOwed: null,
    end: defaultEndDate(today),
    cushion: 100,
    incomes: [],
    bills: [],
    goals: [],
    plans: [],
    envelopes: [
      { id: "groc", name: "Groceries", limit: 60, per: "week" },
      { id: "eat", name: "Eating out", limit: 35, per: "week" },
      { id: "fun", name: "Fun", limit: 25, per: "week" },
      { id: "shop", name: "Shopping", limit: 60, per: "month" },
      { id: OTHER, name: "Other", limit: 20, per: "week" },
    ],
    log: [],
    learned: { ...STARTER_WORDS },
    paydays: [],
    dismissed: [],
    week: null,
    lastMatch: null,
    lastBackup: null,
    history: [],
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
const oneOf = <T extends string>(value: unknown, options: readonly T[]) => check(options.includes(value as T), value as T);

function repeating(item: Fields): RepeatingItem {
  const frequency = oneOf(item.frequency, ["weekly", "biweekly", "monthly"] as const);
  const base = { id: text(item.id), name: text(item.name), amount: amount(item.amount), frequency, next: date(item.next) };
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

function pastMonth(past: Fields, known: (id: string) => string): PastMonth {
  const totals: Record<string, number> = {};
  for (const [id, total] of Object.entries(fields(past.totals))) totals[known(id)] = add(totals[known(id)] ?? 0, amount(total));
  return { month: date(`${text(past.month)}-01`).slice(0, 7), totals };
}

/** A complete state, or null if anything in it is missing or unreadable. */
export function readState(value: unknown): NudgeState | null {
  try {
    const saved = fields(value);
    const envelopes = list(saved.envelopes, (e): Envelope => ({
      id: text(e.id), name: text(e.name), limit: amount(e.limit), per: oneOf(e.per, ["week", "month"] as const),
    }));
    if (!envelopes.some((e) => e.id === OTHER)) envelopes.push({ id: OTHER, name: "Other", limit: 0, per: "week" });
    const known = (id: string) => (envelopes.some((e) => e.id === id) ? id : OTHER);
    return {
      setupDone: check(typeof saved.setupDone === "boolean", saved.setupDone as boolean),
      startedOn: saved.startedOn === null ? null : date(saved.startedOn),
      balance: signed(saved.balance),
      cardOwed: optional(saved.cardOwed, amount), // not in data saved before cards were added
      end: date(saved.end),
      cushion: amount(saved.cushion),
      incomes: list(saved.incomes, repeating),
      bills: list(saved.bills, repeating),
      goals: list(saved.goals, (g) => ({ id: text(g.id), name: text(g.name), amount: amount(g.amount), date: date(g.date) })),
      plans: list(saved.plans, (p) => ({
        id: text(p.id), name: text(p.name), amount: amount(p.amount), direction: oneOf(p.direction, ["in", "out"] as const), date: date(p.date),
      })),
      envelopes,
      log: list(saved.log, (l) => ({
        id: text(l.id), date: date(l.date), text: text(l.text), amount: signed(l.amount), envelope: known(text(l.envelope)),
        ...(l.kind === undefined ? {} : { kind: oneOf(l.kind, ["match", "planned", "income"] as const) }),
      })),
      learned: Object.fromEntries(Object.entries(fields(saved.learned)).map(([word, id]) => [word, known(text(id))])),
      paydays: texts(saved.paydays).map(date),
      dismissed: texts(saved.dismissed),
      week: week(saved.week),
      lastMatch: saved.lastMatch === null ? null : date(saved.lastMatch),
      lastBackup: optional(saved.lastBackup, date),
      history: optional(saved.history, (value) => list(value, (past) => pastMonth(past, known))) ?? [],
    };
  } catch (error) {
    if (error instanceof BadData) return null;
    throw error;
  }
}

// --- Saving in this browser -----------------------------------------------

export const STORAGE_KEY = "nudge.app.v1";
type Store = Pick<Storage, "getItem" | "setItem">;

/** False if the browser won't let us save (storage blocked or full). */
export function saveState(store: Store, state: NudgeState): boolean {
  try {
    store.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

/** "unreadable" is separate from "empty" so the page can warn before saving over damaged data. */
export type Loaded = { status: "ok"; state: NudgeState } | { status: "empty" | "unreadable" };

export function loadState(store: Store): Loaded {
  try {
    const saved = store.getItem(STORAGE_KEY);
    if (saved === null) return { status: "empty" };
    const state = readState(JSON.parse(saved));
    return state ? { status: "ok", state } : { status: "unreadable" };
  } catch {
    return { status: "unreadable" };
  }
}

// --- Backup file ------------------------------------------------------------

const BACKUP_VERSION = 1;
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

export function importBackup(fileText: string): { state: NudgeState } | { error: string } {
  const notBackup = { error: "That isn't a Nudge backup file." };
  let file: Fields;
  try {
    file = fields(JSON.parse(fileText));
  } catch {
    return notBackup;
  }
  if (file.app !== "nudge") return notBackup;
  if (file.version !== BACKUP_VERSION) return { error: "That backup was made by a different version of Nudge." };
  const state = readState(file.state);
  return state ? { state } : { error: "That backup is damaged, so nothing was changed." };
}
