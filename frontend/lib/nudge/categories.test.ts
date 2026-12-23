import { expect, it } from "vitest";
import { usualMonth } from "./categories";
import { stateWith } from "./fixtures";
import { makeBill, makeRepeating } from "./schedule";

it("usualMonth adds up what repeats, and leaves out one-time, removed and goals", () => {
  const state = stateWith({
    incomes: [makeRepeating("a", "Job", 300, "biweekly", "2027-01-15"), makeRepeating("b", "Tutoring", 60, "weekly", "2027-01-08"), makeRepeating("c", "Stipend", 100, "monthly", "2027-02-01"), makeRepeating("d", "Grant", 900, "once", "2027-02-10"), { ...makeRepeating("e", "Old job", 500, "weekly", "2027-01-08"), removed: true }],
    goals: [{ id: "g", name: "Trip", amount: 400, date: "2027-03-10" }],
    categories: [makeBill("r", "Rent", 500, "month", "2027-02-01"), makeBill("l", "Laptop", 900, "once", "2027-02-01"), { id: "s", name: "Emergency fund", amount: 40, per: "month", type: "saving" }, { id: "i", name: "Index fund", amount: 50, per: "month", type: "investing" }, { id: "x", name: "Old", amount: 70, per: "week", type: "spending", removed: true }, { id: "other", name: "Other", amount: 30, per: "week", type: "spending" }],
  });
  // 300 x 26 / 12 + 60 x 52 / 12 + 100, and 500 + 30 x 52 / 12
  expect(usualMonth(state)).toEqual({ earned: 1010, spent: 630, invested: 50, saved: 330, aside: 40 });
});
