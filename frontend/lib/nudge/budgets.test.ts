/** Limits for each category. January 6, 2027 is a Wednesday, so its week started on January 4. */
import { describe, expect, it } from "vitest";
import { saveCategory } from "./actions";
import { budgetable, budgets, hasLimits } from "./budgets";
import { bought, stateWith, WED } from "./fixtures";
import { budgetPerWeek, usualPerWeek } from "./forecast";
import { makeBill } from "./schedule";
import type { NudgeState } from "./state";
import { upgrade } from "./upgrade";

const upgraded = (changes: Parameters<typeof stateWith>[0] = {}) => upgrade(stateWith(changes), WED);
const row = (state: NudgeState, id: string, today = WED) => budgets(state, today)!.rows.find((r) => r.id === id)!;
const without = (state: NudgeState, ...keep: string[]): NudgeState => ({ ...state, categories: state.categories.map((c) => (c.next || keep.includes(c.id) ? c : { ...c, amount: 0 })) });

describe("old limits", () => {
  it("come back as they were, weekly or monthly", () => {
    const now = upgraded();
    expect(budgetable(now).filter((c) => c.amount > 0).map((c) => [c.id, c.amount, c.per])).toEqual([["groc", 60, "week"], ["eat", 35, "week"], ["fun", 25, "week"], ["shop", 60, "month"], ["other", 20, "week"]]);
    expect(budgets(now, WED)!.of).toBe(1166.67);
  });
  it("come back for data that was already moved to one total", () => {
    const moved = { ...upgraded(), budget: 900 };
    expect(row(moved, "groc").amount).toBe("$0 of $60 / week");
    expect(upgrade(moved, WED)).toBe(moved);
  });
});

describe("a limit", () => {
  it("says what's left, or how far over it is", () => {
    expect(row(upgraded({ log: [bought(WED, "walmart", 42, "groc")] }), "groc")).toMatchObject({ amount: "$42 of $60 / week", note: "$18 left · resets Monday", look: "under" });
    expect(row(upgraded({ log: [bought(WED, "walmart", 66, "groc")] }), "groc")).toMatchObject({ note: "$6 over this week", look: "over" });
    expect(row(upgraded({ log: [bought(WED, "walmart", 60, "groc")] }), "groc")).toMatchObject({ note: "$0 left · resets Monday", look: "under" });
    expect(row(upgraded({ log: [bought(WED, "shoes", 75.5, "shop")] }), "shop")).toMatchObject({ note: "$15.50 over this month", look: "over" });
  });
  it("starts again on Monday when it's weekly, also across months", () => {
    const state = upgraded({ log: [bought("2027-01-03", "sunday", 10, "groc"), bought("2027-01-04", "monday", 5, "groc")] });
    expect(row(state, "groc", "2027-01-03").used).toBe(10);
    expect(row(state, "groc", "2027-01-04").used).toBe(5);
    expect(row(state, "groc", "2027-01-11").used).toBe(0);
    const split = upgraded({ log: [bought("2027-01-31", "x", 7, "groc"), bought("2027-01-25", "y", 3, "groc")] });
    expect(row(split, "groc", "2027-01-31").used).toBe(10);
    expect(row(upgraded({ log: [bought("2027-03-30", "x", 8, "groc")] }), "groc", "2027-04-02").used).toBe(8);
  });
  it("starts again on the 1st when it's monthly", () => {
    const state = upgraded({ log: [bought("2027-01-31", "shoes", 40, "shop")] });
    expect(row(state, "shop", "2027-01-31")).toMatchObject({ used: 40, note: "$20 left · resets Feb 1" });
    expect(row(state, "shop", "2027-02-01").used).toBe(0);
  });
  it("is optional: 0 means the category is only tracked", () => {
    const some = without(upgraded(), "groc");
    expect(budgets(some, WED)!.rows.map((r) => r.id)).toEqual(["groc", "rent-repeat"]);
    const none = without(some);
    expect([hasLimits(none), budgets(none, WED)]).toEqual([false, null]);
    const again = saveCategory(none, { ...none.categories.find((c) => c.id === "eat")!, amount: 80, per: "month" }, WED);
    expect(row(again, "eat").amount).toBe("$0 of $80 / month");
  });
});

describe("a bill", () => {
  const paid = bought("2027-01-01", "Rent", 500, "rent", "bill");
  it("is due, then paid, and starts again next month", () => {
    expect(row(upgraded(), "rent-repeat")).toMatchObject({ amount: "$500 / month", note: "Due Feb 1", look: "due" });
    expect(row(upgraded({ log: [paid] }), "rent-repeat")).toMatchObject({ note: "Paid Jan 1", look: "paid" });
    expect(row(upgraded({ log: [paid] }), "rent-repeat", "2027-02-01").look).toBe("due");
  });
  it("doesn't use up the limit of its category", () => {
    const phone = { ...makeBill("phone", "Phone", 30, "month", "2027-02-03"), into: "other" };
    const state = { ...upgraded({ bills: [] }), log: [bought("2027-01-05", "Phone", 30, "other", "bill"), bought(WED, "gift", 4, "other")] };
    const all = { ...state, categories: [...state.categories, phone] };
    expect(row(all, "other").used).toBe(4);
    expect(row(all, "phone").note).toBe("Paid Jan 5");
    expect(budgets(all, WED)!.used).toBe(34);
  });
  it("tells apart two bills in one category", () => {
    const base = upgraded({ bills: [] });
    const two = ["Phone", "Gym"].map((name) => ({ ...makeBill(name, name, 30, "month", "2027-02-03"), into: "other" }));
    const state = { ...base, categories: [...base.categories, ...two], log: [bought("2027-01-05", "Phone", 30, "other", "bill")] };
    expect([row(state, "Phone").look, row(state, "Gym").look]).toEqual(["paid", "due"]);
  });
});

it("the month's total has weekly spending from the whole month, and bills", () => {
  const state = upgraded({ log: [bought("2027-01-02", "a", 20, "groc"), bought(WED, "b", 10.1, "groc"), bought("2026-12-31", "c", 99, "groc"), bought("2027-01-01", "Rent", 500, "rent", "bill")] });
  expect(budgets(state, WED)).toMatchObject({ used: 530.1, of: 1166.67 });
  expect(row(state, "groc").used).toBe(10.1);
});

describe("the forecast", () => {
  it("goes by the limits instead of the single total", () => {
    expect(budgetPerWeek({ ...upgraded(), budget: 5000 })).toBe(budgetPerWeek(stateWith()));
  });
  it("still counts spending in categories without a limit", () => {
    const log = [bought("2026-12-24", "walmart", 120, "groc"), bought("2026-12-28", "tacos", 40)];
    const state = without(upgraded({ log }), "groc");
    // 14 days: $80 a week in all, $20 of it without a limit. Halfway between the plan ($60 + $20) and that.
    expect(usualPerWeek(state, WED)).toBeCloseTo(80, 5);
  });
});
