/** Every change the user can make. Each returns a new state and leaves the old one alone. */
import { add } from "./money";
import { wordToCorrect, type Purchase } from "./quick-add";
import { isEveryday, newId, OTHER, type Envelope, type Goal, type LogItem, type NudgeState, type PlannedItem, type RepeatingItem } from "./state";
import { replanWeek } from "./week";

/** Purchases from before setup were already out of the starting balance. */
const affectsBalance = (state: NudgeState, item: LogItem) => state.startedOn === null || item.date >= state.startedOn;

export function finishSetup(state: NudgeState, today: string): NudgeState {
  return replanWeek({ ...state, setupDone: true, startedOn: today }, today);
}

/** For edits to the plan itself, which set this week's amount again. */
export function editPlan(
  state: NudgeState,
  changes: Partial<Pick<NudgeState, "balance" | "end" | "cushion" | "incomes" | "bills" | "goals" | "plans">>,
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

export const addRepeating = (state: NudgeState, list: "incomes" | "bills", item: RepeatingItem, today: string) =>
  editPlan(state, { [list]: [...state[list], item] }, today);
export const addGoal = (state: NudgeState, goal: Goal, today: string) => editPlan(state, { goals: [...state.goals, goal] }, today);
export const addPlan = (state: NudgeState, plan: PlannedItem, today: string) => editPlan(state, { plans: [...state.plans, plan] }, today);

export function removeFromPlan(state: NudgeState, list: "incomes" | "bills" | "goals" | "plans", id: string, today: string): NudgeState {
  const items: { id: string }[] = state[list];
  return editPlan(state, { [list]: items.filter((item) => item.id !== id) }, today);
}

// --- Purchases ------------------------------------------------------------------

export function logPurchase(state: NudgeState, purchase: Purchase, envelope: string, learn?: string | null): NudgeState {
  const item: LogItem = { id: newId(), date: purchase.date, text: purchase.text, amount: purchase.amount, envelope };
  return {
    ...state,
    log: [...state.log, item],
    balance: affectsBalance(state, item) ? add(state.balance, -item.amount) : state.balance,
    learned: learn ? { ...state.learned, [learn]: envelope } : state.learned,
  };
}

/** Extra money that isn't for an envelope. It raises what's safe to spend, spread over the rest of the plan. */
export function logIncome(state: NudgeState, income: Purchase, today: string): NudgeState {
  const item: LogItem = { id: newId(), date: income.date, text: income.text, amount: income.amount, envelope: OTHER, kind: "income" };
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
  return isEveryday(item) ? next : replanWeek(next, today);
}

/**
 * Corrects a logged item. `amount` keeps its sign: negative for money in. A
 * new envelope also becomes the one its word goes to from now on.
 */
export function editLogItem(state: NudgeState, id: string, changes: Pick<LogItem, "amount" | "date" | "envelope">, today: string): NudgeState {
  const item = state.log.find((l) => l.id === id);
  if (!item) return state;
  const everyday = isEveryday(item);
  const edited: LogItem = { ...item, amount: changes.amount, date: changes.date, envelope: everyday ? changes.envelope : item.envelope };
  const word = edited.envelope === item.envelope || item.kind === "match" || item.amount < 0 ? null : wordToCorrect(state, item.text);
  const effect = (l: LogItem) => (affectsBalance(state, l) ? -l.amount : 0);
  const next: NudgeState = {
    ...state,
    balance: add(state.balance, -effect(item), effect(edited)),
    log: state.log.map((l) => (l === item ? edited : l)),
    learned: word ? { ...state.learned, [word]: edited.envelope } : state.learned,
  };
  // Moving a purchase in or out of this week changes what the week started with.
  const start = state.week?.start ?? today;
  const changedWeek = item.date < start !== edited.date < start;
  return !everyday || changedWeek ? replanWeek(next, today) : next;
}

/**
 * Answers "Did this happen?". Yes takes it off (or adds it to) the balance. No
 * drops it, which is also right if it was already logged as a purchase.
 */
export function answerPlanned(state: NudgeState, list: "goals" | "plans", id: string, happened: boolean, today: string): NudgeState {
  const item = list === "goals" ? state.goals.find((g) => g.id === id) : state.plans.find((p) => p.id === id);
  if (!item) return state;
  const amount = "direction" in item && item.direction === "in" ? -item.amount : item.amount;
  const paid: NudgeState = happened
    ? {
        ...state,
        balance: add(state.balance, -amount),
        log: [...state.log, { id: newId(), date: today, text: item.name, amount, envelope: OTHER, kind: "planned" }],
      }
    : state;
  return removeFromPlan(paid, list, id, today);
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
      ? [...state.log, { id: newId(), date: today, text: "not logged (bank match)", amount: unlogged, envelope: OTHER, kind: "match" }]
      : state.log;
  return { state: { ...state, balance, cardOwed, log, lastMatch: today }, unlogged };
}

// --- Envelopes ------------------------------------------------------------------

// Envelopes guide spending but don't set this week's amount, so these leave it alone.

export const addEnvelope = (state: NudgeState, envelope: Envelope): NudgeState => ({ ...state, envelopes: [...state.envelopes, envelope] });

export const setEnvelopeLimit = (state: NudgeState, id: string, limit: number): NudgeState => ({
  ...state,
  envelopes: state.envelopes.map((e) => (e.id === id ? { ...e, limit } : e)),
});

/** Moves its purchases, past totals and learned words to Other, which itself can't be removed. */
export function removeEnvelope(state: NudgeState, id: string): NudgeState {
  if (id === OTHER) return state;
  return {
    ...state,
    envelopes: state.envelopes.filter((e) => e.id !== id),
    log: state.log.map((l) => (l.envelope === id ? { ...l, envelope: OTHER } : l)),
    learned: Object.fromEntries(Object.entries(state.learned).map(([word, to]) => [word, to === id ? OTHER : to])),
    history: state.history.map((past) => {
      const { [id]: moved, ...totals } = past.totals;
      return moved === undefined ? past : { ...past, totals: { ...totals, [OTHER]: add(totals[OTHER] ?? 0, moved) } };
    }),
  };
}

export const dismissMonthly = (state: NudgeState, text: string): NudgeState => ({ ...state, dismissed: [...state.dismissed, text] });
