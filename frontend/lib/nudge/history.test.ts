import { describe, expect, it } from "vitest";
import { deletePastMonth, saveIncome, removeCategory, removeIncome, saveCategory, savePastMonth } from "./actions";
import { bought, stateWith, WED } from "./fixtures";
import { forecast } from "./forecast";
import { addMonths, firstMonth, monthName, monthSpending, monthsToAdd, monthView, yearView } from "./history";
import { insights } from "./insights";
import { catchUp, makeBill, makeRepeating } from "./schedule";
import type { NudgeState } from "./state";
import { replanWeek, thisWeek } from "./week";
import { hero } from "./week-view";

const NOV = "2026-11";
const typed = { groc: 210.5, eat: 90 };
/** A month from before setup, so the balance has it already. */
const whole = (state: NudgeState, month: string, totals: Record<string, number>, income?: Record<string, number>) => savePastMonth(state, { month, totals, ...(income ? { income } : {}) }, WED);

it("months count across years", () => {
  expect(addMonths("2027-01", -1)).toBe("2026-12");
  expect(addMonths("2026-12", 1)).toBe("2027-01");
  expect(addMonths("2026-03", -15)).toBe("2024-12");
  expect(monthName("2026-03")).toBe("March 2026");
});

describe("past months", () => {
  const state = replanWeek(stateWith({ log: [bought(WED, "coffee", 5)] }), WED);
  const added = whole(state, NOV, typed);

  it("change nothing but the history", () => {
    expect(added).toEqual({ ...state, history: [{ month: NOV, totals: typed }] });
    expect(thisWeek(added, WED)).toEqual(thisWeek(state, WED));
    expect(hero(added, thisWeek(added, WED), WED)).toEqual(hero(state, thisWeek(state, WED), WED));
    expect(forecast(added, WED)).toEqual(forecast(state, WED));
    expect(insights(added, WED)).toEqual(insights(state, WED));
  });
  it("can be edited and deleted", () => {
    const edited = whole(whole(added, "2026-10", { eat: 40 }), NOV, { eat: 50 });
    expect(edited.history).toEqual([{ month: "2026-10", totals: { eat: 40 } }, { month: NOV, totals: { eat: 50 } }]);
    expect(deletePastMonth(added, NOV, WED)).toEqual(state);
  });
  it("offers finished months that aren't there yet", () => {
    const months = monthsToAdd(added, WED);
    expect(months.slice(0, 2)).toEqual(["2026-12", "2026-10"]);
    expect(months[months.length - 1]).toBe("2025-01");
  });
  it("keep a category that's been removed", () => {
    const after = removeCategory(whole(state, NOV, { ...typed, other: 10 }), "eat", WED);
    expect(monthSpending(after, NOV)).toMatchObject({ spent: 310.5, byCategory: { groc: 210.5, eat: 90, other: 10 } });
    expect(monthView(after, NOV).spending.map((r) => r.category.id)).toContain("eat");
    expect(monthView(after, "2026-10").spending.map((r) => r.category.id)).not.toContain("eat");
  });
});

describe("monthView", () => {
  const log = [
    bought("2026-12-02", "coffee", 5), bought("2026-12-09", "coffee run", 6.5), bought("2026-12-10", "walmart", 80, "groc"), bought("2026-12-20", "walmart", 190, "groc"),
    bought("2026-12-11", "boots", 70, "shop"), bought("2026-12-12", "boots refund", -20, "shop"), bought("2026-12-13", "Trip", 400, "other", "planned"),
    bought("2026-12-14", "grant", -300, "other", "income"), bought("2026-12-15", "not logged", 9, "other", "match"), bought("2026-11-30", "coffee", 99), bought("2027-01-01", "coffee", 99),
  ];
  const view = monthView(stateWith({ log }), "2026-12");
  it("adds up the month, goals included", () => {
    expect(view).toMatchObject({ source: "logged", earned: 300, spent: 740.5, saved: -440.5, aside: 0, goals: 400, byCategory: { groc: 270, eat: 11.5, shop: 50, fun: 0, other: 9 } });
  });
  it("compares each category with a month's worth of its amount", () => {
    const rows = Object.fromEntries(view.spending.map((e) => [e.category.id, [e.used, e.planned, e.over]]));
    expect(rows).toMatchObject({ groc: [270, 260, 10], shop: [50, 60, 0] }); // $60 a week is $260 a month
  });
  it("lists repeat purchases, biggest first", () => {
    expect(view.repeats).toEqual([{ name: "Walmart", times: 2, total: 270 }, { name: "Coffee", times: 2, total: 11.5 }]);
  });
  it("adds typed totals and entries together", () => {
    const both = monthView(whole(stateWith({ log }), "2026-12", { eat: 100 }), "2026-12");
    expect(both).toMatchObject({ source: "typed", spent: 840.5, goals: 400, earned: 300, byCategory: { groc: 270, eat: 111.5 } });
    expect(both.repeats).toHaveLength(2);
  });
  it("knows when a month is empty", () => {
    expect(monthView(stateWith(), NOV)).toMatchObject({ source: null, earned: null, spent: 0, saved: null, repeats: [] });
  });
  it("starts from the first month with anything in it", () => {
    expect(firstMonth(stateWith(), WED)).toBe("2027-01");
    expect(firstMonth(stateWith({ log }), WED)).toBe(NOV);
    expect(firstMonth(whole(stateWith({ log }), "2026-02", typed), WED)).toBe("2026-02");
  });
});

describe("yearView", () => {
  const year = (months: Record<string, Record<string, number>>, changes = {}, today = "2027-03-10") =>
    yearView(stateWith({ history: Object.entries(months).map(([month, totals]) => ({ month, totals })), ...changes }), "2027", today);
  const view = year({ "2027-01": { groc: 200, eat: 100 }, "2027-02": { groc: 420, other: 30 }, "2026-12": { eat: 999 } }, { log: [bought("2027-03-02", "coffee", 12)] });

  it("has twelve months, split by the categories used, with Other last", () => {
    expect(view.months).toHaveLength(12);
    expect(view.groups.map((g) => g.name)).toEqual(["Groceries", "Eating out", "Other"]);
    expect(view.months[1]).toEqual({ month: "2027-02", source: "typed", earned: null, spent: 450, invested: 0, saved: null, aside: 0, parts: [420, 0, 30], future: false });
    expect(view.months.map((m) => m.future)).toEqual([...Array(3).fill(false), ...Array(9).fill(true)]);
  });
  it("averages finished months, leaving out this one and empty ones", () => {
    expect(view.stats).toMatchObject({ averageSpent: 375, count: 2, biggest: { month: "2027-02" }, smallest: { month: "2027-01" } });
    expect(view.months[2]).toMatchObject({ source: "logged", spent: 12 });
    expect(year({}, { log: [bought("2027-03-02", "coffee", 12)] }).stats).toBeNull();
  });
  it("has round gridlines that fit the tallest bar", () => {
    expect(view.ticks).toEqual([0, 200, 400, 600]);
    expect(year({}).ticks[0]).toBe(0);
  });
  it("draws all but the six biggest as part of Other", () => {
    const categories = [...Array(8).keys()].map((i) => ({ id: `e${i}`, name: `E${i}`, amount: 10, per: "week" as const, type: "spending" as const }));
    const many = year({ "2027-01": { e0: 1, e1: 2, e2: 3, e3: 4, e4: 5, e5: 6, e6: 7, e7: 8, other: 2 } }, { categories: [...categories, { id: "other", name: "Other", amount: 0, per: "week", type: "spending" }] });
    expect(many.groups).toHaveLength(7);
    expect(many.months[0]).toMatchObject({ spent: 38, parts: [3, 4, 5, 6, 7, 8, 5] });
  });
  it("doesn't draw below zero when more came back than was spent", () => {
    const back = year({}, { log: [bought("2027-02-02", "boots refund", -40, "shop"), bought("2027-02-03", "coffee", 10)] });
    expect(back.months[1]).toMatchObject({ spent: -30, parts: [10, 0] });
  });
});

describe("spent and saved", () => {
  const bills = [makeBill("rent", "Rent", 500, "month", "2027-02-01"), makeBill("inv", "Investing", 100, "month", "2027-02-05", "saving")];
  const paid = catchUp(stateWith({ bills }), "2027-02-05").state;
  it("are kept apart, with bills counted as spent", () => {
    expect(monthSpending(paid, "2027-02")).toMatchObject({ source: "logged", spent: 500, aside: 100 });
    const view = monthView(paid, "2027-02");
    expect(view.saving.map((r) => [r.category.name, r.used, r.planned])).toEqual([["Investing", 100, 100]]);
    expect(view.spending[0]).toMatchObject({ category: { name: "Rent" }, used: 500, planned: 500, over: 0 });
    expect(view.repeats).toEqual([]);
  });
  it("work for typed months, and in the year without saving in the bars", () => {
    const typedToo = whole(paid, "2027-01", { rent: 500, inv: 80, eat: 20 });
    expect(monthSpending(typedToo, "2027-01")).toMatchObject({ spent: 520, aside: 80 });
    const view = yearView(typedToo, "2027", "2027-03-02");
    expect(view.groups.map((g) => g.name)).toEqual(["Rent", "Eating out", "Other"]);
    expect(view.months[0]).toMatchObject({ spent: 520, aside: 80, parts: [500, 20, 0] });
    expect(view.stats).toMatchObject({ averageSpent: 510 });
  });
});

describe("money in and saved", () => {
  const paid = catchUp(stateWith(), "2027-02-01").state; // $400 on Jan 15 and 29, rent on Feb 1
  it("counts income as it arrives, and extra money as other income", () => {
    const state = { ...paid, log: [...paid.log, bought("2027-01-20", "venmo", -25, "other", "income"), bought("2027-01-21", "coffee", 5), bought("2027-01-22", "coffee refund", -5)] };
    const view = monthView(state, "2027-01");
    expect(view).toMatchObject({ earned: 825, spent: 0, saved: 825, aside: 0 });
    expect(view.income).toEqual([{ id: "pay", name: "Pay", amount: 800 }, { id: "other", name: "Other income", amount: 25 }]);
  });
  it("takes both spending and saving off", () => {
    const state = whole(stateWith({ bills: [makeBill("inv", "Investing", 100, "month", "2027-02-05", "saving")] }), NOV, { groc: 300, inv: 150 }, { pay: 800, other: 20 });
    expect(monthSpending(state, NOV)).toMatchObject({ earned: 820, spent: 300, saved: 520, aside: 150 });
  });
  it("isn't guessed for months typed without income", () => {
    expect(monthSpending(whole(stateWith(), NOV, typed), NOV)).toMatchObject({ earned: null, saved: null });
  });
  it("keeps the name of an income that was removed", () => {
    expect(monthView(removeIncome(paid, "pay", "2027-02-01"), "2027-01").income).toEqual([{ id: "pay", name: "Pay", amount: 800 }]);
  });
  it("keeps investments apart, so the four sections add up", () => {
    const bills = [makeBill("etf", "Index fund", 100, "month", "2027-02-05", "investing"), makeBill("em", "Emergency fund", 50, "month", "2027-02-05", "saving")];
    const state = whole(stateWith({ bills }), NOV, { groc: 300, etf: 100, em: 50 }, { pay: 800 });
    expect(monthSpending(state, NOV)).toMatchObject({ earned: 800, spent: 300, invested: 100, saved: 400, aside: 50 });
    expect(monthView(state, NOV).investing.map((r) => [r.category.name, r.used])).toEqual([["Index fund", 100]]);
    expect(yearView(state, "2026", WED)).toMatchObject({ totals: { earned: 800, spent: 300, invested: 100, saved: 400 }, stats: { averageInvested: 100, averageSaved: 400 } });
  });
  it("adds up the year, leaving months without income out of saved", () => {
    const state = whole(whole(stateWith(), "2026-10", { eat: 100 }, { pay: 300 }), NOV, { eat: 999 });
    expect(yearView(state, "2026", WED).totals).toEqual({ earned: 300, spent: 1099, invested: 0, saved: 200, aside: 0, withoutIncome: 1 });
    expect(yearView(state, "2025", WED).totals).toEqual({ earned: null, spent: 0, invested: 0, saved: null, aside: 0, withoutIncome: 0 });
  });
});

describe("one-time items in the past", () => {
  const laptop = saveCategory(stateWith(), makeBill("lap", "Laptop", 900, "once", "2026-11-03"), WED);
  const state = saveIncome(laptop, makeRepeating("g", "Grant", 500, "once", "2026-11-04"), WED);
  it("show in their month only", () => {
    const view = monthView(state, NOV);
    expect(view).toMatchObject({ earned: 500, spent: 900, saved: -400, income: [{ name: "Grant", amount: 500 }] });
    expect(view.spending.find((r) => r.category.id === "lap")).toMatchObject({ used: 900, planned: 900, over: 0 });
    expect(monthView(state, "2026-12").spending.map((r) => r.category.id)).not.toContain("lap");
    expect(firstMonth(state, WED)).toBe(NOV);
  });
  it("still show if the month's totals are typed in without them", () => {
    expect(monthSpending(whole(state, NOV, { groc: 100 }, { pay: 800 }), NOV)).toMatchObject({ earned: 1300, spent: 1000 });
  });
  it("are part of Other in the year's bars", () => {
    const view = yearView(state, "2026", WED);
    expect(view.groups.map((g) => g.name)).toEqual(["Other"]);
    expect(view.months[10]).toMatchObject({ spent: 900, parts: [900] });
  });
});
