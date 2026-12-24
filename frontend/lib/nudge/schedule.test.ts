import { describe, expect, it } from "vitest";
import { bought, stateWith, WED } from "./fixtures";
import { awaitingAnswer, catchUp, changeRepeating, makeBill, makeRepeating, nextAfter, paydayProblem, upcoming } from "./schedule";

describe("catchUp", () => {
  it("fills in what happened while the app was closed", () => {
    const { state, filled } = catchUp(stateWith(), "2027-02-01");
    expect(filled.map((f) => [f.name, f.amount, f.date])).toEqual([
      ["Pay", 400, "2027-01-15"], ["Pay", 400, "2027-01-29"], ["Rent", -500, "2027-02-01"],
    ]);
    expect(state.balance).toBe(3300);
    expect(state.incomes[0].next).toBe("2027-02-12");
    expect(state.categories[0].next).toBe("2027-03-01");
    expect(state.log).toMatchObject([
      { date: "2027-01-15", text: "Pay", amount: -400, kind: "income", source: "pay" }, { date: "2027-01-29", text: "Pay", amount: -400, kind: "income", source: "pay" },
      { date: "2027-02-01", text: "Rent", amount: 500, category: "rent", kind: "bill" },
    ]);
    expect(state.paydays).toEqual(["2027-01-15", "2027-01-29"]);
  });
  it("does nothing the second time, or when nothing is due", () => {
    const once = catchUp(stateWith(), "2027-02-01").state;
    expect(catchUp(once, "2027-02-01")).toEqual({ state: once, filled: [] });
    const state = stateWith();
    expect(catchUp(state, WED).state).toBe(state);
  });
  it("returns a bill on the 31st to the 31st after February", () => {
    let bill = makeBill("b", "Rent", 500, "month", "2027-01-31");
    const dates = [];
    for (let i = 0; i < 4; i++) {
      dates.push(bill.next!);
      bill = { ...bill, next: nextAfter({ ...bill, next: bill.next! }, bill.next!) };
    }
    expect(dates).toEqual(["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30"]);
  });
  it("doesn't lose cents", () => {
    const bills = [makeBill("a", "A", 0.1, "week", WED), makeBill("b", "B", 0.2, "week", WED)];
    expect(catchUp(stateWith({ balance: 1, incomes: [], bills }), WED).state.balance).toBe(0.7);
  });
});

describe("upcoming", () => {
  const goal = (date: string) => ({ goals: [{ id: "g", name: "Trip", amount: 400, date }] });
  it("lists events in date order up to the end date", () => {
    const events = upcoming(stateWith({ end: "2027-02-01", ...goal("2027-01-20") }), WED);
    expect(events.map((e) => [e.date, e.amount])).toEqual([["2027-01-15", 400], ["2027-01-20", -400], ["2027-01-29", 400], ["2027-02-01", -500]]);
  });
  it("holds a past goal's money until it's answered", () => {
    const state = stateWith(goal("2027-01-04"));
    expect(upcoming(state, WED)[0]).toMatchObject({ date: WED, amount: -400 });
    expect(awaitingAnswer(state, WED)).toHaveLength(1);
  });
  it("has one-time items once, on their day", () => {
    const state = stateWith({ incomes: [makeRepeating("g", "Grant", 500, "once", "2027-02-10")], bills: [makeBill("l", "Laptop", 900, "once", "2027-02-11"), makeBill("late", "Late", 5, "once", "2028-01-01")] });
    expect(upcoming(state, WED).map((e) => [e.date, e.amount])).toEqual([["2027-02-10", 500], ["2027-02-11", -900]]);
  });
  describe("saving", () => {
    const save = (per: "week" | "month", more = {}) =>
      stateWith({ incomes: [], bills: [{ id: "inv", name: "Investing", amount: 100, per, type: "saving" }], end: "2027-02-28", ...more });
    const list = (state: ReturnType<typeof save>) => upcoming(state, WED).map((e) => [e.date, e.amount, e.kind]);
    it("without a due date is set aside by the end of each month", () => {
      expect(list(save("month"))).toEqual([["2027-01-31", -100, "saving"], ["2027-02-28", -100, "saving"]]);
    });
    it("or each week", () => {
      expect(list(save("week", { end: "2027-01-17" }))).toEqual([["2027-01-10", -100, "saving"], ["2027-01-17", -100, "saving"]]);
    });
    it("treats investments the same way", () => {
      const invest = stateWith({ incomes: [], bills: [{ id: "etf", name: "Index fund", amount: 100, per: "month", type: "investing" }], end: "2027-02-28" });
      expect(list(invest)).toEqual(list(save("month")).map(([date, amount, kind]) => [date, amount, kind]));
    });
    it("only sets aside what hasn't been saved yet", () => {
      expect(list(save("month", { log: [bought(WED, "etf", 60, "inv", "saving")] }))[0]).toEqual(["2027-01-31", -40, "saving"]);
      expect(list(save("month", { log: [bought(WED, "etf", 160, "inv", "saving")] }))).toEqual([["2027-02-28", -100, "saving"]]);
    });
    it("with a due date pays itself like a bill", () => {
      const state = stateWith({ incomes: [], bills: [makeBill("inv", "Investing", 100, "month", "2027-01-10", "saving")], end: "2027-01-31" });
      expect(list(state)).toEqual([["2027-01-10", -100, "saving"]]);
    });
  });
});

describe("changing income in place", () => {
  const job = { ...makeRepeating("j", "Job", 400, "monthly", "2027-01-31"), next: "2027-02-28" };
  it("keeps the 31st unless the date or how often changes", () => {
    expect(changeRepeating(job, { amount: 450 })).toEqual({ ...job, amount: 450 });
    expect(changeRepeating(job, { next: "2027-02-15" })).toMatchObject({ next: "2027-02-15", dayOfMonth: 15 });
    expect(changeRepeating(job, { frequency: "weekly" })).toEqual({ id: "j", name: "Job", amount: 400, frequency: "weekly", next: "2027-02-28" });
  });
  it("needs a payday after today, so nothing half-typed is added", () => {
    expect(["", "2027-01-06", "2027-01-05"].map((d) => paydayProblem(d, "2027-01-06"))).toEqual(Array(3).fill("Pick a date after today."));
    expect(paydayProblem("2027-01-07", "2027-01-06")).toBeNull();
    expect(paydayProblem("2031-01-07", "2027-01-06")).toMatch(/two years/);
  });
});
