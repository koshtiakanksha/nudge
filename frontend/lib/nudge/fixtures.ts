/** Shared by the tests. January 6, 2027 is a Wednesday. */
import { blankState, type LogItem, type NudgeState } from "./state";
import { makeRepeating } from "./schedule";

export const WED = "2027-01-06";

export const stateWith = (changes: Partial<NudgeState> = {}): NudgeState => ({
  ...blankState(WED), setupDone: true, startedOn: "2027-01-04", balance: 3000, end: "2027-05-15",
  incomes: [makeRepeating("pay", "Pay", 400, "biweekly", "2027-01-15")],
  bills: [makeRepeating("rent", "Rent", 500, "monthly", "2027-02-01")],
  ...changes,
});

let count = 0;
export const bought = (date: string, text: string, amount: number, envelope = "eat", kind?: LogItem["kind"]): LogItem =>
  ({ id: `l${count++}`, date, text, amount, envelope, ...(kind ? { kind } : {}) });
