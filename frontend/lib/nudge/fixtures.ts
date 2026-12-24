/** Shared by the tests. January 6, 2027 is a Wednesday. */
import { addDays } from "../runway";
import { blankState, type Category, type LogItem, type NudgeState } from "./state";
import { makeBill, makeRepeating } from "./schedule";

export const WED = "2027-01-06";

const RENT = makeBill("rent", "Rent", 500, "month", "2027-02-01");

/** Each with an amount of its own, as before there was one monthly budget. */
const CATEGORIES: Category[] = [
  { id: "groc", name: "Groceries", amount: 60, per: "week", type: "spending" },
  { id: "eat", name: "Eating out", amount: 35, per: "week", type: "spending" },
  { id: "fun", name: "Fun", amount: 25, per: "week", type: "spending" },
  { id: "shop", name: "Shopping", amount: 60, per: "month", type: "spending" },
  { id: "other", name: "Other", amount: 20, per: "week", type: "spending" },
];
const { budget: _budget, investGoals: _goals, ...BLANK } = blankState(WED);

/** `bills` are categories with a due date, added to the starting ones. */
export const stateWith = ({ bills = [RENT], ...changes }: Partial<NudgeState> & { bills?: Category[] } = {}): NudgeState => ({
  ...BLANK, setupDone: true, startedOn: "2027-01-04", balance: 3000, end: "2027-05-15",
  incomes: [makeRepeating("pay", "Pay", 400, "biweekly", "2027-01-15")],
  categories: [...bills, ...CATEGORIES],
  ...changes,
});

let count = 0;
export const bought = (date: string, text: string, amount: number, category = "eat", kind?: LogItem["kind"]): LogItem =>
  ({ id: `l${count++}`, date, text, amount, category, ...(kind ? { kind } : {}) });

/** The same amount every day for four weeks, up to WED. */
export const spending = (perDay: number, category = "groc", text = "aldi"): LogItem[] =>
  Array.from({ length: 28 }, (_, i) => bought(addDays(WED, -i), text, perDay, category));
