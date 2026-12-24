/** Every change the user can make. Each returns a new state and leaves the old one alone. */
import { looksFixed } from "./fixed";
import { affectsPlan, kindIn, PER_YEAR, withKind } from "./categories";
import { add } from "./money";
import { learn, nameToLearn, type Purchase } from "./quick-add";
import { bankEffect, monthOf } from "./history";
import { catchUp, finished } from "./schedule";
import { isEveryday, newId, OTHER, type Category, type Goal, type LogItem, type NudgeState, type PastMonth, type RepeatingItem } from "./state";
import { replanWeek } from "./week";

const findCategory = (state: NudgeState, id: string) => state.categories.find((c) => c.id === id);

/** The balance already includes anything from before setup, or added with a date in the past. */
const affectsBalance = (state: NudgeState, item: LogItem) => !item.historyOnly && (state.startedOn === null || item.date >= state.startedOn);

export function finishSetup(state: NudgeState, today: string): NudgeState {
  return replanWeek({ ...state, setupDone: true, startedOn: today }, today);
}

/** For edits to the plan itself, which set this week's amount again. */
export function editPlan(
  state: NudgeState,
  changes: Partial<Pick<NudgeState, "balance" | "end" | "cushion" | "incomes" | "goals">>,
  today: string
): NudgeState {
  return replanWeek({ ...state, ...changes }, today);
}

/** What the bank should show, before the card is paid. */
export const bankMoney = (state: NudgeState) => add(state.balance, state.cardOwed ?? 0);

export const setBankMoney = (state: NudgeState, bank: number, today: string) =>
  editPlan(state, { balance: add(bank, -(state.cardOwed ?? 0)) }, today);

/** Money in the bank stays the same, so owing more leaves less to spend. */
export const setCardOwed = (state: NudgeState, cardOwed: number | null, today: string) =>
  editPlan({ ...state, cardOwed }, { balance: add(bankMoney(state), -(cardOwed ?? 0)) }, today);

/** The list with an item added, or put in place of the one with the same id. */
const put = <T extends { id: string }>(items: T[], item: T): T[] =>
  items.some((i) => i.id === item.id) ? items.map((i) => (i.id === item.id ? item : i)) : [...items, item];

/** Adds or changes an income. A one-time one in the past only goes in History. */
export function saveIncome(state: NudgeState, income: RepeatingItem, today: string): NudgeState {
  if (income.frequency === "once" && income.next < today) {
    const item: LogItem = { id: newId(), date: income.next, text: income.name, amount: -income.amount, category: OTHER, kind: "income", source: income.id, historyOnly: true };
    const next = { ...state, incomes: put(state.incomes, { ...income, removed: true as const }), log: [...state.log, item] };
    return next.incomes.length > state.incomes.length ? next : replanWeek(next, today); // a waiting one no longer counts in the plan
  }
  const next = { ...state, incomes: put(state.incomes, income) };
  return replanWeek(catchUp(next, today).state, today); // one dated today arrives now
}

/** If any of it ever arrived or was typed in, History still shows it. */
export function removeIncome(state: NudgeState, id: string, today: string): NudgeState {
  const used = state.log.some((l) => l.source === id) || state.history.some((past) => past.income?.[id]);
  const incomes = used ? state.incomes.map((i) => (i.id === id ? { ...i, removed: true as const } : i)) : state.incomes.filter((i) => i.id !== id);
  return editPlan(state, { incomes }, today);
}

export const saveGoal = (state: NudgeState, goal: Goal, today: string) => editPlan(state, { goals: put(state.goals, goal) }, today);
export const removeGoal = (state: NudgeState, id: string, today: string) => editPlan(state, { goals: state.goals.filter((g) => g.id !== id) }, today);

export const setBudget = (state: NudgeState, budget: number | null, today: string) => replanWeek({ ...state, budget }, today);

/** From this month on. What's already waiting stays, unless it's let go. */
export function setInvestGoal(state: NudgeState, typed: number, today: string, letGo = false, per: "week" | "biweekly" | "month" = "month"): NudgeState {
  const amount = add((typed * PER_YEAR[per]) / 12);
  const from = today.slice(0, 7);
  const goals = state.investGoals ?? [];
  const fresh = letGo || goals.some((g) => g.from === from && g.fresh);
  return replanWeek({ ...state, investGoals: [...goals.filter((g) => g.from !== from), { from, amount, ...(fresh ? { fresh: true as const } : {}), ...(per === "month" ? {} : { typed: { amount: typed, per } }) }] }, today);
}

// --- Purchases ------------------------------------------------------------------

export function logPurchase(state: NudgeState, purchase: Purchase, category: string, today: string, name?: string | null): NudgeState {
  const logged: LogItem = { id: newId(), date: purchase.date, text: purchase.text, amount: purchase.amount, category };
  const item = withKind(logged, kindIn(findCategory(state, category), undefined));
  const next: NudgeState = {
    ...state,
    log: [...state.log, item],
    balance: affectsBalance(state, item) ? add(state.balance, -item.amount) : state.balance,
    learned: name ? learn(state.learned, name, category) : state.learned,
  };
  return isEveryday(item) ? next : replanWeek(next, today); // saving isn't part of the week's spending
}

/** For a purchase typed as just an amount. It's spent right away, and its category can wait. */
export function logUnsorted(state: NudgeState, purchase: Purchase, today: string): NudgeState {
  const next = logPurchase(state, purchase, OTHER, today);
  return { ...next, log: next.log.map((l, i) => (i === next.log.length - 1 ? { ...l, unsorted: true } : l)) };
}

/** Newest first. */
export const toSort = (state: NudgeState) => state.log.filter((l) => l.unsorted).reverse();

const sorted = ({ unsorted: _, ...item }: LogItem): LogItem => item;

export function sortItem(state: NudgeState, id: string, category: string, today: string): NudgeState {
  const item = state.log.find((l) => l.id === id);
  if (!item?.unsorted) return state;
  const next = editLogItem(state, id, { ...item, category }, today);
  return { ...next, log: next.log.map((l) => (l.id === id ? sorted(l) : l)) };
}

/** Extra money that isn't for a category. It raises what's safe to spend, spread over the rest of the plan. */
export function logIncome(state: NudgeState, income: Purchase, today: string): NudgeState {
  const item: LogItem = { id: newId(), date: income.date, text: income.text, amount: income.amount, category: OTHER, kind: "income" };
  const balance = affectsBalance(state, item) ? add(state.balance, -item.amount) : state.balance;
  return replanWeek({ ...state, balance, log: [...state.log, item] }, today);
}

export function deleteLogItem(state: NudgeState, id: string, today: string): NudgeState {
  const item = state.log.find((l) => l.id === id);
  if (!item) return state;
  const next = {
    ...state,
    log: state.log.filter((l) => l !== item),
    balance: affectsBalance(state, item) ? add(state.balance, item.amount) : state.balance,
  };
  // Everyday spending is already added back when the week is worked out. Other money changes the plan.
  return isEveryday(item) || item.historyOnly ? next : replanWeek(next, today);
}

/** Payments a category made itself belong to it, and planned or extra money has no category. */
export const canMove = (item: LogItem) => isEveryday(item) || item.kind === "saving";

/** Every entry in a month and any totals typed for it. Entries that changed the balance change it back. */
export function deleteMonth(state: NudgeState, month: string, today: string): NudgeState {
  const entries = state.log.filter((l) => monthOf(l.date) === month);
  return deletePastMonth(entries.reduce((next, l) => deleteLogItem(next, l.id, today), state), month, today);
}

/** Puts a month's totals in place of any typed before, and moves the bank balance by the difference. */
function setPastMonth(state: NudgeState, month: string, past: PastMonth | null, today: string): NudgeState {
  const before = state.history.find((p) => p.month === month);
  const moved = add(bankEffect(past ?? undefined), -bankEffect(before));
  const history = [...state.history.filter((p) => p !== before), ...(past ? [past] : [])].sort((a, b) => a.month.localeCompare(b.month));
  const next = { ...state, history, balance: add(state.balance, moved) };
  return moved === 0 ? next : replanWeek(next, today);
}

/** One total for each category in a month, added to its entries. `inBank` if the balance doesn't include them yet. */
export const savePastMonth = (state: NudgeState, { inBank, ...past }: Omit<PastMonth, "inBank"> & { inBank?: boolean }, today: string) =>
  setPastMonth(state, past.month, { ...past, ...(inBank ? { inBank: true as const } : {}) }, today);

/** Takes the totals away. Entries that were part of them count again. */
export const deletePastMonth = (state: NudgeState, month: string, today: string): NudgeState =>
  setPastMonth({ ...state, log: state.log.map((l) => (l.inTotal && monthOf(l.date) === month ? counted(l) : l)) }, month, null, today);

const counted = ({ inTotal: _, ...item }: LogItem): LogItem => item;

/** What's marked on an item because of its date: that it's from before setup. */
export function marked(state: NudgeState, item: LogItem): LogItem {
  const { historyOnly: _before, ...rest } = item;
  return { ...rest, ...(state.startedOn && item.date < state.startedOn ? { historyOnly: true as const } : {}) };
}

/** Moving an item to another month, or across the day setup finished, can change how it counts. */
function redated(state: NudgeState, item: LogItem, date: string): LogItem {
  const start = state.startedOn;
  const crossed = !!start && item.date < start !== date < start;
  const kept = monthOf(item.date) === monthOf(date) ? item : counted(item);
  return crossed ? marked(state, { ...kept, date }) : kept;
}

/**
 * Corrects a logged item. `amount` keeps its sign: negative for money in. A
 * new category also becomes the one its store goes to from now on.
 */
export function editLogItem(state: NudgeState, id: string, changes: Pick<LogItem, "amount" | "date" | "category" | "text">, today: string): NudgeState {
  const item = state.log.find((l) => l.id === id);
  if (!item) return state;
  const category = canMove(item) ? changes.category : item.category;
  const edited = withKind({ ...redated(state, category === item.category ? item : sorted(item), changes.date), text: changes.text, amount: changes.amount, date: changes.date, category }, kindIn(findCategory(state, category), item.kind));
  const name = edited.category === item.category || item.kind === "match" || item.amount < 0 ? null : nameToLearn(state, edited.text);
  const effect = (l: LogItem) => (affectsBalance(state, l) ? -l.amount : 0);
  const next: NudgeState = {
    ...state,
    balance: add(state.balance, -effect(item), effect(edited)),
    log: state.log.map((l) => (l === item ? edited : l)),
    learned: name ? learn(state.learned, name, edited.category) : state.learned,
  };
  if (item.historyOnly && edited.historyOnly) return next;
  // Moving a purchase in or out of this week changes what the week started with.
  const start = state.week?.start ?? today;
  const changedWeek = item.date < start !== edited.date < start;
  return !isEveryday(item) || !isEveryday(edited) || changedWeek ? replanWeek(next, today) : next;
}

/**
 * Answers "Did this happen?". Yes takes the goal off the balance. No drops it,
 * which is also right if it was already logged as a purchase.
 */
export function answerGoal(state: NudgeState, id: string, happened: boolean, today: string): NudgeState {
  const goal = state.goals.find((g) => g.id === id);
  if (!goal) return state;
  const item: LogItem = { id: newId(), date: today, text: goal.name, amount: goal.amount, category: OTHER, kind: "planned" };
  return removeGoal(happened ? { ...state, balance: add(state.balance, -goal.amount), log: [...state.log, item] } : state, id, today);
}

// --- Bank match -----------------------------------------------------------------

/**
 * Sets the balance to the bank's, minus what's owed on the card. Returns the
 * money that wasn't logged, negative if there's more than expected.
 */
export function matchBank(state: NudgeState, bank: number, today: string, cardOwed = state.cardOwed): { state: NudgeState; unlogged: number } {
  const balance = add(bank, -(cardOwed ?? 0));
  const unlogged = add(state.balance, -balance);
  const log: LogItem[] =
    unlogged > 0.5
      ? [...state.log, { id: newId(), date: today, text: "not logged (bank match)", amount: unlogged, category: OTHER, kind: "match" }]
      : state.log;
  return { state: { ...state, balance, cardOwed, log, lastMatch: today }, unlogged };
}

// --- Categories -----------------------------------------------------------------

/**
 * Adds a category, or replaces the one with the same id. Everyday budgets guide
 * spending but don't change what's safe. A one-time one in the past only goes in
 * History.
 */
export function saveCategory(state: NudgeState, category: Category, today: string): NudgeState {
  const before = findCategory(state, category.id);
  const past = category.per === "once" && category.next !== undefined && category.next < today;
  const saved = past ? finished(category) : category;
  const others = state.categories.filter((c) => c.id !== OTHER);
  const next: NudgeState = {
    ...state,
    categories: before ? state.categories.map((c) => (c === before ? saved : c.into === category.id ? { ...c, type: category.type } : c)) : [...others, saved, ...state.categories.filter((c) => c.id === OTHER)],
    // Switching between spending and saving takes what's already logged with it.
    log: before && before.type !== category.type ? state.log.map((l) => (l.category === category.id ? withKind(l, kindIn(category, l.kind)) : l)) : state.log,
  };
  if (past) {
    const item: LogItem = { id: newId(), date: category.next!, text: category.name, amount: category.amount, category: category.id, kind: "bill", historyOnly: true };
    next.log = [...next.log, item];
    return before && affectsPlan(before) ? replanWeek(next, today) : next;
  }
  return affectsPlan(category) || (before && affectsPlan(before)) ? replanWeek(catchUp(next, today).state, today) : next; // one dated today is paid now
}

/** Takes a category off the list. If anything was logged or typed in it, History still shows it. Other can't be removed. */
export function removeCategory(state: NudgeState, id: string, today: string): NudgeState {
  const category = findCategory(state, id);
  if (!category || id === OTHER) return state;
  const used = state.log.some((l) => l.category === id) || state.history.some((past) => past.totals[id]);
  const next: NudgeState = {
    ...state,
    categories: (used ? state.categories.map((c) => (c === category ? finished(c) : c)) : state.categories.filter((c) => c !== category)).map((c) => (c.into === id ? { ...c, into: OTHER, type: "spending" as const } : c)),
    learned: Object.fromEntries(Object.entries(state.learned).filter(([, to]) => to !== id)),
  };
  return affectsPlan(category) ? replanWeek(next, today) : next;
}

/**
 * Removes a spending category and moves what was in it to Other. Savings and
 * investments stay where they are, or they'd turn into spending.
 */
export function deleteCategory(state: NudgeState, id: string, today: string): NudgeState {
  if (id === OTHER || findCategory(state, id)?.type !== "spending") return removeCategory(state, id, today);
  const history = state.history.map((past) => {
    const { [id]: moved, ...totals } = past.totals;
    return moved === undefined ? past : { ...past, totals: { ...totals, [OTHER]: add(totals[OTHER] ?? 0, moved) } };
  });
  return removeCategory({ ...state, history, log: state.log.map((l) => (l.category === id ? { ...l, category: OTHER } : l)) }, id, today);
}

/** Choosing what Nudge would say anyway goes back to letting it work that out. */
export function setFixed(state: NudgeState, id: string, fixed: boolean, today: string): NudgeState {
  return {
    ...state,
    categories: state.categories.map((c) => {
      if (c.id !== id) return c;
      const { fixed: _old, ...category } = c;
      return looksFixed(state, category, today) === fixed ? category : { ...category, fixed };
    }),
  };
}

// --- Remembered stores ------------------------------------------------------------

export const changeStore = (state: NudgeState, name: string, category: string): NudgeState => ({ ...state, learned: { ...state.learned, [name]: category } });

/** Goes back to the built-in list, or to asking. */
export const forgetStore = (state: NudgeState, name: string): NudgeState => ({
  ...state,
  learned: Object.fromEntries(Object.entries(state.learned).filter(([known]) => known !== name)),
});

export const dismissMonthly = (state: NudgeState, text: string): NudgeState => ({ ...state, dismissed: [...state.dismissed, text] });
