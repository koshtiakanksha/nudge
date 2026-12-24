/** "Will my money last?". Amounts are easy to check by hand: $20 a day, and March 16 is 70 days from January 6, both included. */
import { describe, expect, it } from "vitest";
import { bought, spending, stateWith, WED } from "./fixtures";
import { lasting, lastingChart, weeklyPace, type Lasting } from "./lasting";
import { makeBill, makeRepeating } from "./schedule";
import type { NudgeState } from "./state";

const END = "2027-03-16";
type Changes = Parameters<typeof stateWith>[0];
const state = (changes: Changes = {}): NudgeState => stateWith({ bills: [], incomes: [], budget: null, investGoals: [], end: END, balance: 700, log: spending(20), ...changes });
const answer = (changes: Changes = {}) => lasting(state(changes), WED) as Lasting;
const HOME = { id: "home", name: "Rent", amount: 0, per: "month" as const, type: "spending" as const };
const RENT = makeBill("r", "Rent", 600, "month", "2027-02-01");

describe("the pace", () => {
  it("is the real average week, not the limits", () => {
    expect(weeklyPace(state(), WED)).toEqual({ perWeek: 140, from: "spent" });
  });
  it("starts from the limits, and waits without them", () => {
    const log = spending(20).slice(0, 13);
    expect(weeklyPace(state({ log }), WED)).toEqual({ perWeek: 153.85, from: "limits" });
    expect(lasting(state({ log, categories: [] }), WED)).toBe("early");
  });
  it("counts rent typed by hand once a month, however long the log is", () => {
    for (const days of [14, 28]) {
      const log = [...spending(20).slice(0, days), bought("2027-01-02", "january", 520, "home")];
      expect(weeklyPace(state({ bills: [HOME], log }), WED)!.perWeek).toBe(260); // 140 and 520 × 12/52
    }
  });
  it("leaves out what already repeats", () => {
    const gym = makeBill("g", "Gym", 30, "month", "2027-02-03");
    const log = [...spending(20), bought("2027-01-02", "rent", 600, "other"), bought("2027-01-03", "Gym", 30, "other")];
    expect(weeklyPace(state({ bills: [RENT, gym], log }), WED)!.perWeek).toBe(140);
  });
});

describe("running short", () => {
  it("finds the day, and the most a week that makes it", () => {
    expect(answer()).toMatchObject({ runsOut: "2027-02-10", now: 140, target: 70, crossing: 34 });
  });
  it("makes it at the target, and not at a dollar more", () => {
    const found = answer({ bills: [RENT], incomes: [makeRepeating("p", "Pay", 333, "biweekly", "2027-01-15")], balance: 911 });
    expect(found.runsOut).not.toBeNull();
    expect(Math.min(...found.targetLine!)).toBeGreaterThanOrEqual(0);
    const more = found.targetLine!.map((dollars, i) => dollars - (i + 1) / 7);
    expect(Math.min(...more)).toBeLessThan(0);
  });
  it("counts a dip before payday, even if it ends above $0", () => {
    const found = answer({ balance: 200, incomes: [makeRepeating("p", "Pay", 3000, "monthly", "2027-02-01")] });
    expect(found.runsOut).toBe("2027-01-16");
    expect(found.line.at(-1)).toBeGreaterThan(0);
    expect(found.target).toBe(53); // $200 over the 26 days before pay
  });
  it("says so when even $0 a week isn't enough", () => {
    expect(answer({ bills: [RENT], balance: 500 })).toMatchObject({ target: null, targetLine: null, shortAnyway: 700 });
  });
  it("never says to spend $0 less", () => {
    const found = answer({ balance: 1399.5 });
    expect([found.now, found.target]).toEqual([140, 139]);
  });
});

describe("making it", () => {
  it("says what's left", () => {
    expect(answer({ balance: 2000 })).toMatchObject({ runsOut: null, left: 600, target: null, targetLine: null, crossing: null });
    expect(answer({ balance: 1400 })).toMatchObject({ runsOut: null, left: 0 });
  });
  it("takes off savings, investing and goals to come", () => {
    const goals = [{ id: "t", name: "Trip", amount: 300, date: "2027-02-20" }];
    expect(answer({ balance: 2000, goals })).toMatchObject({ left: 300, setAside: 300 });
  });
  it("works on the last day, and stops after it", () => {
    expect(answer({ end: WED })).toMatchObject({ left: 680, line: [680] });
    expect(lasting(state({ end: "2027-01-05" }), WED)).toBe("ended");
  });
});

it("keeps the chart readable when the pace goes far below $0", () => {
  const found = answer({ log: spending(200) });
  const c = lastingChart(found, WED);
  expect(found.line.at(-1)).toBeLessThan(-10000);
  expect(c.ticks[0]).toBeGreaterThanOrEqual(-500);
  expect(c.y(0)).toBeGreaterThan(50);
  expect(c.target!.split(" ")).toHaveLength(70);
});

describe("the tip", () => {
  const log = [...spending(12, "eat", "tacos"), ...spending(30, "groc", "walmart")];
  const amount = (text: string) => Number(text.split("$").at(-1)!.replace(",", ""));
  it("cuts about a quarter of the biggest thing that isn't a need, and adds up", () => {
    const { tip, left } = answer({ log, balance: 9000 });
    expect(tip).toMatch(/^Cut eating out by \$20\/week → \$[\d,]+$/);
    expect(amount(tip!) - left).toBe(200); // 10 weeks
  });
  it("says how much longer money lasts, and never says to cut rent", () => {
    expect(answer({ log, balance: 1500 }).tip).toMatch(/^Cut eating out by \$20\/week → lasts until \w+ \d+$/);
    expect(answer({ bills: [HOME], log: [...spending(20), bought("2027-01-02", "january", 520, "home")] }).tip).toBeNull();
    expect(answer({ log, end: "2027-01-12" }).tip).toBeNull();
  });
});
