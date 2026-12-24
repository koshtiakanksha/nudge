/** Limits for a week, two weeks or a month, and removing a category. January 6, 2027 is a Wednesday, and setup was that Monday. */
import { describe, expect, it } from "vitest";
import { deleteCategory, savePastMonth, setInvestGoal } from "./actions";
import { budgets, totalLimits } from "./budgets";
import { twoWeeksOf } from "./dates";
import { bought, stateWith, WED } from "./fixtures";
import { monthSpending } from "./history";
import { investing, typedGoal } from "./invest";
import { upcoming } from "./schedule";
import { importBackup, exportBackup, type Category, type NudgeState } from "./state";

const INVEST = { id: "inv", name: "Index fund", amount: 0, per: "month" as const, type: "investing" as const };
const state = (changes: Parameters<typeof stateWith>[0] = {}): NudgeState => stateWith({ bills: [INVEST], budget: null, investGoals: [], ...changes });
const only = (changes: Partial<Category>) => ({ categories: stateWith({ bills: [] }).categories.map((c) => ({ ...c, amount: 0, ...(c.id === "groc" ? changes : {}) })) });

describe("every 2 weeks", () => {
  it("counts from the week of setup, before it too", () => {
    expect(["2027-01-04", "2027-01-17", "2027-01-18", "2027-01-03", "2026-12-20"].map((day) => twoWeeksOf(day, "2027-01-06"))).toEqual(["2027-01-04", "2027-01-04", "2027-01-18", "2026-12-21", "2026-12-07"]);
  });
  it("adds up both weeks and says when it starts again", () => {
    const s = state({ ...only({ amount: 100, per: "biweekly" }), log: [bought("2027-01-03", "old", 9, "groc"), bought("2027-01-05", "a", 30, "groc"), bought("2027-01-13", "b", 90, "groc")] });
    expect(budgets(s, WED)!.rows[0]).toMatchObject({ amount: "$30 of $100 / 2 weeks", note: "$70 left · resets Jan 18" });
    expect(budgets(s, "2027-01-13")!.rows[0]).toMatchObject({ amount: "$120 of $100 / 2 weeks", note: "$20 over these 2 weeks" });
    expect(budgets(s, "2027-01-18")!.rows[0].amount).toBe("$0 of $100 / 2 weeks");
  });
  it("holds back savings once in two weeks, not every week", () => {
    const fund = { ...INVEST, id: "em", name: "Fund", type: "saving" as const, amount: 40, per: "biweekly" as const };
    const held = upcoming(state({ bills: [fund], incomes: [], end: "2027-02-01" }), WED);
    expect(held.map((e) => [e.date, e.amount])).toEqual([["2027-01-17", -40], ["2027-01-31", -40]]);
  });
});

it("adds limits up for a month, without repeating payments", () => {
  expect(totalLimits(state(only({ amount: 60, per: "week" })))).toBe(260);
  expect(totalLimits(state(only({ amount: 60, per: "biweekly" })))).toBe(130);
  expect(totalLimits(state(only({ amount: 60, per: "month" })))).toBe(60);
  expect(totalLimits(stateWith())).toBe(666.67); // $140 a week and $60 a month, rent not included
  expect(totalLimits(state(only({})))).toBe(0);
});

describe("an invest goal that isn't monthly", () => {
  const weekly = setInvestGoal(state(), 25, WED, false, "week");
  it("comes to a monthly goal, and remembers what was typed", () => {
    expect(investing(weekly, "2027-01").goal).toBe(108.33);
    expect(typedGoal(weekly, "2027-01")).toEqual({ amount: 25, per: "week" });
    expect(investing(setInvestGoal(weekly, 25, WED, false, "biweekly"), "2027-01").goal).toBe(54.17);
    expect(typedGoal(setInvestGoal(weekly, 80, WED), "2027-01")).toEqual({ amount: 80, per: "month" });
  });
  it("survives a backup", () => {
    expect(importBackup(exportBackup(weekly, WED).text)).toMatchObject({ state: { investGoals: weekly.investGoals } });
  });
});

describe("removing a category", () => {
  const repeat = { id: "n", name: "Box", amount: 15, per: "month" as const, type: "spending" as const, next: "2027-02-01", dayOfMonth: 1, into: "groc" };
  const s = savePastMonth(state({ bills: [INVEST, repeat], learned: { aldi: "groc", tacos: "eat" }, log: [bought(WED, "aldi", 12, "groc"), bought(WED, "x", 3, "other"), bought(WED, "vanguard", 50, "inv", "saving")] }), { month: "2026-11", totals: { groc: 200, other: 10.5, eat: 5 } }, WED);
  const gone = deleteCategory(s, "groc", WED);
  it("moves its entries, totals and repeats to Other, and changes no sums", () => {
    expect(gone.categories.some((c) => c.id === "groc")).toBe(false);
    expect(gone.log.map((l) => l.category)).toEqual(["other", "other", "inv"]);
    expect(gone.history[0].totals).toEqual({ other: 210.5, eat: 5 });
    expect(gone.categories.find((c) => c.id === "n")!.into).toBe("other");
    expect(gone.learned).toEqual({ tacos: "eat" });
    for (const month of ["2026-11", "2027-01"]) expect(monthSpending(gone, month).spent).toBe(monthSpending(s, month).spent);
    expect(gone.balance).toBe(s.balance);
  });
  it("never turns investments into spending", () => {
    const after = deleteCategory(s, "inv", WED);
    expect(after.categories.find((c) => c.id === "inv")!.removed).toBe(true);
    expect(monthSpending(after, "2027-01")).toMatchObject({ invested: 50, spent: 15 });
  });
  it("can't remove Other", () => expect(deleteCategory(s, "other", WED)).toBe(s));
});
