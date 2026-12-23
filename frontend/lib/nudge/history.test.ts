import { describe, expect, it } from "vitest";
import { removeCategory } from "./actions";
import { bought, stateWith, WED } from "./fixtures";
import { forecast } from "./forecast";
import { addMonths, deletePastMonth, firstMonth, monthName, monthSpending, monthsToAdd, monthView, savePastMonth, yearView } from "./history";
import { insights } from "./insights";
import { catchUp, makeBill } from "./schedule";
import { replanWeek, thisWeek } from "./week";
import { hero } from "./week-view";

const NOV = "2026-11";
const typed = { groc: 210.5, eat: 90 };

it("months count across years", () => {
  expect(addMonths("2027-01", -1)).toBe("2026-12");
  expect(addMonths("2026-12", 1)).toBe("2027-01");
  expect(addMonths("2026-03", -15)).toBe("2024-12");
  expect(monthName("2026-03")).toBe("March 2026");
});

describe("past months", () => {
  const state = replanWeek(stateWith({ log: [bought(WED, "coffee", 5)] }), WED);
  const added = savePastMonth(state, NOV, typed);

  it("change nothing but the history", () => {
    expect(added).toEqual({ ...state, history: [{ month: NOV, totals: typed }] });
    expect(thisWeek(added, WED)).toEqual(thisWeek(state, WED));
    expect(hero(added, thisWeek(added, WED), WED)).toEqual(hero(state, thisWeek(state, WED), WED));
    expect(forecast(added, WED)).toEqual(forecast(state, WED));
    expect(insights(added, WED)).toEqual(insights(state, WED));
  });
  it("can be edited and deleted", () => {
    const edited = savePastMonth(savePastMonth(added, "2026-10", { eat: 40 }), NOV, { eat: 50 });
    expect(edited.history).toEqual([{ month: "2026-10", totals: { eat: 40 } }, { month: NOV, totals: { eat: 50 } }]);
    expect(deletePastMonth(added, NOV)).toEqual(state);
  });
  it("offers finished months that aren't there yet", () => {
    const months = monthsToAdd(added, WED);
    expect(months.slice(0, 2)).toEqual(["2026-12", "2026-10"]);
    expect(months[months.length - 1]).toBe("2025-01");
  });
  it("keep a category that's been removed", () => {
    const after = removeCategory(savePastMonth(state, NOV, { ...typed, other: 10 }), "eat", WED);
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
  it("adds up the month, without goals or extra money", () => {
    expect(view).toMatchObject({ source: "logged", spent: 340.5, saved: 0, byCategory: { groc: 270, eat: 11.5, shop: 50, fun: 0, other: 9 } });
  });
  it("compares each category with a month's worth of its amount", () => {
    const rows = Object.fromEntries(view.spending.map((e) => [e.category.id, [e.used, e.planned, e.over]]));
    expect(rows).toMatchObject({ groc: [270, 260, 10], shop: [50, 60, 0] }); // $60 a week is $260 a month
  });
  it("lists repeat purchases, biggest first", () => {
    expect(view.repeats).toEqual([{ name: "Walmart", times: 2, total: 270 }, { name: "Coffee", times: 2, total: 11.5 }]);
  });
  it("uses typed totals instead of the log, not on top of it", () => {
    const both = monthView(savePastMonth(stateWith({ log }), "2026-12", { eat: 100 }), "2026-12");
    expect(both).toMatchObject({ source: "typed", spent: 100 });
    expect(both.repeats).toHaveLength(2);
  });
  it("knows when a month is empty", () => {
    expect(monthView(stateWith(), NOV)).toMatchObject({ source: null, spent: 0, saved: 0, repeats: [] });
  });
  it("starts from the first month with anything in it", () => {
    expect(firstMonth(stateWith(), WED)).toBe("2027-01");
    expect(firstMonth(stateWith({ log }), WED)).toBe(NOV);
    expect(firstMonth(savePastMonth(stateWith({ log }), "2026-02", typed), WED)).toBe("2026-02");
  });
});

describe("yearView", () => {
  const year = (months: Record<string, Record<string, number>>, changes = {}, today = "2027-03-10") =>
    yearView(stateWith({ history: Object.entries(months).map(([month, totals]) => ({ month, totals })), ...changes }), "2027", today);
  const view = year({ "2027-01": { groc: 200, eat: 100 }, "2027-02": { groc: 420, other: 30 }, "2026-12": { eat: 999 } }, { log: [bought("2027-03-02", "coffee", 12)] });

  it("has twelve months, split by the categories used, with Other last", () => {
    expect(view.months).toHaveLength(12);
    expect(view.groups.map((g) => g.name)).toEqual(["Groceries", "Eating out", "Other"]);
    expect(view.months[1]).toEqual({ month: "2027-02", source: "typed", spent: 450, saved: 0, parts: [420, 0, 30], future: false });
    expect(view.months.map((m) => m.future)).toEqual([...Array(3).fill(false), ...Array(9).fill(true)]);
  });
  it("averages finished months, leaving out this one and empty ones", () => {
    expect(view.stats).toMatchObject({ averageSpent: 375, averageSaved: 0, count: 2, biggest: { month: "2027-02" }, smallest: { month: "2027-01" } });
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
    expect(monthSpending(paid, "2027-02")).toMatchObject({ source: "logged", spent: 500, saved: 100 });
    const view = monthView(paid, "2027-02");
    expect(view.saving.map((r) => [r.category.name, r.used, r.planned])).toEqual([["Investing", 100, 100]]);
    expect(view.spending[0]).toMatchObject({ category: { name: "Rent" }, used: 500, planned: 500, over: 0 });
    expect(view.repeats).toEqual([]);
  });
  it("work for typed months, and in the year without saving in the bars", () => {
    const typedToo = savePastMonth(paid, "2027-01", { rent: 500, inv: 80, eat: 20 });
    expect(monthSpending(typedToo, "2027-01")).toMatchObject({ spent: 520, saved: 80 });
    const view = yearView(typedToo, "2027", "2027-03-02");
    expect(view.groups.map((g) => g.name)).toEqual(["Rent", "Eating out", "Other"]);
    expect(view.months[0]).toMatchObject({ spent: 520, saved: 80, parts: [500, 20, 0] });
    expect(view.stats).toMatchObject({ averageSpent: 510, averageSaved: 90 });
  });
});
