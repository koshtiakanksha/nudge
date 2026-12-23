/** Shared by the tests. January 6, 2027 is a Wednesday. */
import { blankState, type Category, type LogItem, type NudgeState } from "./state";
import { makeBill, makeRepeating } from "./schedule";

export const WED = "2027-01-06";

const RENT = makeBill("rent", "Rent", 500, "month", "2027-02-01");

/** `bills` are categories with a due date, added to the starting ones. */
export const stateWith = ({ bills = [RENT], ...changes }: Partial<NudgeState> & { bills?: Category[] } = {}): NudgeState => ({
  ...blankState(WED), setupDone: true, startedOn: "2027-01-04", balance: 3000, end: "2027-05-15",
  incomes: [makeRepeating("pay", "Pay", 400, "biweekly", "2027-01-15")],
  categories: [...bills, ...blankState(WED).categories],
  ...changes,
});

let count = 0;
export const bought = (date: string, text: string, amount: number, category = "eat", kind?: LogItem["kind"]): LogItem =>
  ({ id: `l${count++}`, date, text, amount, category, ...(kind ? { kind } : {}) });
