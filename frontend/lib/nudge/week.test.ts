import { describe, expect, it } from "vitest";
import { editPlan, finishSetup, logPurchase, matchBank, saveCategory } from "./actions";
import { bought, stateWith, WED } from "./fixtures";
import { catchUp, makeBill, makeRepeating } from "./schedule";
import { blankState } from "./state";
import { computeWeek, ensureWeek, laterWeeks, planWeeks, replanWeek, thisWeek } from "./week";

const event = (date: string, amount: number) => ({ date, amount, name: "x", kind: "bill" as const });
const plain = { incomes: [], bills: [], cushion: 0 };

describe("planWeeks", () => {
  it("splits money evenly when nothing else happens", () => {
    // Wednesday to Sunday, then two full weeks: 19 days.
    const weeks = planWeeks({ from: WED, end: "2027-01-24", opening: 290, cushion: 100, events: [] });
    expect(weeks.map((w) => [w.start, w.days, w.amount])).toEqual([[WED, 5, 50], ["2027-01-11", 7, 70], ["2027-01-18", 7, 70]]);
  });
  it("saves up for a later bill, then spreads what arrives after it", () => {
    const weeks = planWeeks({
      from: "2027-01-04", end: "2027-01-24", opening: 240, cushion: 0, events: [event("2027-01-17", -100), event("2027-01-18", 210)],
    });
    expect(weeks.map((w) => w.amount)).toEqual([70, 70, 210]);
    expect(weeks[0].limitedBy).toBe("2027-01-17");
  });
  it("gives $0 and says how short when bills can't be covered", () => {
    const [week] = planWeeks({ from: "2027-01-04", end: "2027-01-10", opening: 50, cushion: 100, events: [event("2027-01-08", -60)] });
    expect(week).toMatchObject({ amount: 0, shortBy: 110 });
  });
  it("never lets a week's end drop below the cushion", () => {
    const events = [event("2027-01-15", 333), event("2027-02-01", -712), event("2027-02-12", 401), event("2027-03-01", -712)];
    let balance = 1800;
    for (const week of planWeeks({ from: WED, end: "2027-03-20", opening: balance, cushion: 75, events })) {
      balance += week.events.reduce((sum, e) => sum + e.amount, 0) - week.amount;
      expect(balance).toBeGreaterThanOrEqual(75 - 1e-6);
    }
  });
});

describe("this week's number", () => {
  // Monday to Sunday, two weeks, $140 with no cushion: $70 each.
  const state = stateWith({ ...plain, balance: 140, end: "2027-01-17" });
  it("stays fixed as money is spent", () => {
    const start = ensureWeek(state, "2027-01-04");
    const after = logPurchase(start, { text: "shoes", amount: 90, date: WED }, "shop", WED);
    expect(thisWeek(start, "2027-01-04")).toMatchObject({ planned: 70, left: 70 });
    expect(thisWeek(after, WED)).toMatchObject({ planned: 70, spent: 90, left: -20 });
  });
  it("still shows overspending after a Setup edit", () => {
    const over = logPurchase(ensureWeek(state, "2027-01-04"), { text: "shoes", amount: 90, date: WED }, "shop", WED);
    expect(thisWeek(editPlan(over, { cushion: 0 }, WED), WED).left).toBe(-20);
    expect(thisWeek(saveCategory(over, { ...over.categories.find((c) => c.id === "shop")!, amount: 5 }, WED), WED).left).toBe(-20);
  });
  it("is the same if the app is first opened midweek, after payday", () => {
    const withPay = { ...state, incomes: [makeRepeating("p", "Pay", 140, "weekly", "2027-01-05")], end: "2027-01-10" };
    const monday = computeWeek(withPay, "2027-01-04").amount;
    expect(computeWeek(catchUp(withPay, WED).state, WED).amount).toBe(monday);
  });
  it("starts again on Monday, with overspending taken out of what's left", () => {
    const over = logPurchase(ensureWeek(state, "2027-01-04"), { text: "shoes", amount: 90, date: WED }, "shop", WED);
    expect(thisWeek(over, "2027-01-11")).toMatchObject({ planned: 50, spent: 0, left: 50 });
  });
  it("covers only the days left in the setup week", () => {
    const done = finishSetup({ ...blankState(WED), ...plain, balance: 120, end: "2027-01-17" }, WED);
    expect(thisWeek(done, WED)).toMatchObject({ planned: 50, start: WED });
  });
  it("counts money found by a bank match as spent, without moving the target", () => {
    const { state: matched, unlogged } = matchBank(ensureWeek(state, "2027-01-04"), 115, WED);
    expect(unlogged).toBe(25);
    expect(thisWeek(replanWeek(matched, WED), WED)).toMatchObject({ planned: 70, spent: 25 });
  });
  it("explains itself with numbers that add up", () => {
    const week = computeWeek(stateWith(), WED);
    const r = week.reason!;
    const perWeek = ((r.opening + r.moneyIn - r.moneyOut - r.cushion) * 7) / r.days;
    expect(r.perWeek).toBeCloseTo(perWeek, 1);
    expect(week.amount).toBe(Math.floor(perWeek));
    expect(r.biggestBill).toBe("Rent");
  });
  it("is $0 with no explanation once the plan has ended", () => {
    expect(computeWeek(stateWith({ end: "2027-01-05" }), WED)).toMatchObject({ amount: 0, reason: null });
  });
});

describe("goEasy", () => {
  const tight = stateWith({
    balance: 600, incomes: [makeRepeating("p", "Pay", 1500, "biweekly", "2027-01-09")], bills: [makeBill("r", "Rent", 560, "month", "2027-01-08")],
  });
  it("warns about rent on Friday when pay comes on Saturday", () => {
    expect(thisWeek(tight, WED).goEasy).toEqual({ amount: 0, until: "2027-01-09", lowDate: "2027-01-08", lowBalance: 40 });
  });
  it("says how much is safe until then", () => {
    expect(thisWeek({ ...tight, balance: 700 }, WED).goEasy).toMatchObject({ amount: 40, until: "2027-01-09" });
  });
  it("is quiet when the whole amount is available", () => {
    expect(thisWeek(stateWith(), WED).goEasy).toBeNull();
  });
});

describe("laterWeeks", () => {
  it("starts next Monday and shrinks after overspending", () => {
    const state = ensureWeek(stateWith({ ...plain, balance: 210, end: "2027-01-24" }), "2027-01-04");
    expect(laterWeeks(state, "2027-01-04").map((w) => [w.start, w.amount])).toEqual([["2027-01-11", 70], ["2027-01-18", 70]]);
    const over = { ...state, balance: 100, log: [bought(WED, "shoes", 110)] };
    expect(laterWeeks(over, WED).map((w) => w.amount)).toEqual([50, 50]);
  });
});
