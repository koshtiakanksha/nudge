import { describe, expect, it } from "vitest";
import { stateWith, WED } from "./fixtures";
import { awaitingAnswer, catchUp, makeRepeating, nextAfter, upcoming } from "./schedule";

describe("catchUp", () => {
  it("fills in what happened while the app was closed", () => {
    const { state, filled } = catchUp(stateWith(), "2027-02-01");
    expect(filled.map((f) => [f.name, f.amount, f.date])).toEqual([
      ["Pay", 400, "2027-01-15"], ["Pay", 400, "2027-01-29"], ["Rent", -500, "2027-02-01"],
    ]);
    expect(state.balance).toBe(3300);
    expect(state.incomes[0].next).toBe("2027-02-12");
    expect(state.bills[0].next).toBe("2027-03-01");
    expect(state.paydays).toEqual(["2027-01-15", "2027-01-29"]);
  });
  it("does nothing the second time, or when nothing is due", () => {
    const once = catchUp(stateWith(), "2027-02-01").state;
    expect(catchUp(once, "2027-02-01")).toEqual({ state: once, filled: [] });
    const state = stateWith();
    expect(catchUp(state, WED).state).toBe(state);
  });
  it("returns a bill on the 31st to the 31st after February", () => {
    let bill = makeRepeating("b", "Rent", 500, "monthly", "2027-01-31");
    const dates = [];
    for (let i = 0; i < 4; i++) {
      dates.push(bill.next);
      bill = { ...bill, next: nextAfter(bill, bill.next) };
    }
    expect(dates).toEqual(["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30"]);
  });
  it("doesn't lose cents", () => {
    const bills = [makeRepeating("a", "A", 0.1, "weekly", WED), makeRepeating("b", "B", 0.2, "weekly", WED)];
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
    expect(awaitingAnswer(state, WED).goals).toHaveLength(1);
  });
  it("doesn't count Coming up income once its date comes, until confirmed", () => {
    const state = stateWith({ incomes: [], bills: [], plans: [{ id: "p", name: "Refund", amount: 300, direction: "in", date: WED }] });
    expect(upcoming(state, "2027-01-05")).toHaveLength(1);
    expect(upcoming(state, WED)).toHaveLength(0);
    expect(awaitingAnswer(state, WED).plans).toHaveLength(1);
  });
});
